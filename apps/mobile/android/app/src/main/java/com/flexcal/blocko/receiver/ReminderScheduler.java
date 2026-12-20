package com.flexcal.blocko.receiver;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.UserManager;
import android.util.Log;
import com.flexcal.blocko.MainActivity;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Single writer for Capacitor, boot recovery and alarm delivery, even without a WebView. */
public final class ReminderScheduler {
    private static final String TAG = "BlockoAlarm";
    private static final String RECORDS = "blocko_alarms_store";
    private static final String INDEX = "blocko_alarm_times";
    private static final String MIGRATED = "_migrated";
    private static final String ARMED = "_armed";
    static final String ACTION = "com.flexcal.blocko.ACTION_ALARM_TRIGGER";
    private final Context context;
    private final AlarmManager manager;
    private final SharedPreferences index;
    private final SharedPreferences records;
    private final AlarmQueue queue = new AlarmQueue();
    private final Set<Long> armed = new HashSet<>();
    private final Map<String, JSONObject> updates = new HashMap<>();

    private ReminderScheduler(Context context) {
        this.context = context;
        manager = context.getSystemService(AlarmManager.class);
        // Never put a title, body, or the user's calendar in device-protected storage.
        index = context.createDeviceProtectedStorageContext().getSharedPreferences(INDEX, Context.MODE_PRIVATE);
        records = context.getSystemService(UserManager.class).isUserUnlocked()
            ? context.getSharedPreferences(RECORDS, Context.MODE_PRIVATE) : null;
        for (Map.Entry<String, ?> entry : index.getAll().entrySet()) {
            if (MIGRATED.equals(entry.getKey())) continue;
            try {
                JSONArray times = new JSONArray((String) entry.getValue());
                List<Long> series = new ArrayList<>();
                for (int i = 0; i < times.length(); i++) series.add(times.getLong(i));
                if (ARMED.equals(entry.getKey())) armed.addAll(series);
                else queue.entries.put(entry.getKey(), series);
            } catch (Exception e) {
                Log.w(TAG, "Ignoring unreadable alarm time index entry", e);
            }
        }
    }

    public static boolean canScheduleExact(Context context) {
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        return manager != null && (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms());
    }

    public static synchronized int pendingCount(Context context) {
        return new ReminderScheduler(context).queue.entries.size();
    }

    public static synchronized void sync(Context context, JSONArray alarms, JSONArray cancelled, boolean replace)
        throws JSONException {
        ReminderScheduler scheduler = new ReminderScheduler(context);
        if (scheduler.records == null) throw new IllegalStateException("Calendar storage locked");
        boolean migrated = scheduler.migrateLegacy();
        long now = System.currentTimeMillis();
        for (int i = 0; i < cancelled.length(); i++) scheduler.queue.entries.remove(cancelled.getString(i));
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject alarm = alarms.getJSONObject(i);
            String id = alarm.getString("id");
            scheduler.queue.replace(id, timesOf(alarm), now);
            scheduler.updates.put(id, alarm);
        }
        if (replace) scheduler.queue.entries.keySet().retainAll(scheduler.updates.keySet());
        scheduler.reconcile(replace || migrated);
    }

    public static synchronized void recover(Context context, boolean force) {
        ReminderScheduler scheduler = new ReminderScheduler(context);
        boolean migrated = scheduler.migrateLegacy();
        scheduler.reconcile(force || migrated);
    }

    private static List<Long> timesOf(JSONObject alarm) throws JSONException {
        List<Long> times = new ArrayList<>();
        times.add(alarm.getLong("triggerTimestamp"));
        JSONArray following = alarm.optJSONArray("following");
        if (following != null) {
            for (int i = 0; i < following.length(); i++) {
                long at = following.getJSONObject(i).getLong("triggerTimestamp");
                if (at > times.get(times.size() - 1)) times.add(at);
            }
        }
        return times;
    }

    private boolean migrateLegacy() {
        if (records == null || index.getBoolean(MIGRATED, false)) return false;
        // Older APKs had only credential-protected records and hashCode-keyed alarms.
        // Never import a second time: a locked boot may already have delivered a reminder.
        for (Map.Entry<String, ?> entry : records.getAll().entrySet()) {
            try {
                String id = entry.getKey();
                queue.entries.put(id, timesOf(new JSONObject((String) entry.getValue())));
                Intent legacy = new Intent(context, AlarmReceiver.class).setAction(ACTION).setPackage(context.getPackageName());
                cancel(PendingIntent.getBroadcast(context, id.hashCode(), legacy,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE));
            } catch (Exception e) {
                Log.w(TAG, "Cannot migrate legacy reminder", e);
            }
        }
        return true;
    }

    private void reconcile(boolean force) {
        long now = System.currentTimeMillis();
        queue.drain(now, this::deliver);
        // Overdue, permission-blocked reminders are still in the queue, but no longer occupy
        // a wakeup. Track the real slots separately so clearing the calendar cancels all of them.
        Set<Long> nextWindow = queue.window(now);
        Set<Long> registered = new HashSet<>();
        for (long at : nextWindow) {
            if ((!force && armed.contains(at)) || arm(at)) registered.add(at);
        }
        for (long at : armed) {
            if (!nextWindow.contains(at)) cancel(operation(at, PendingIntent.FLAG_NO_CREATE));
        }

        // commit(), not apply(): the process can be reclaimed as soon as the receiver finishes.
        SharedPreferences.Editor editor = index.edit().clear();
        if (records != null || index.getBoolean(MIGRATED, false)) editor.putBoolean(MIGRATED, true);
        editor.putString(ARMED, new JSONArray(registered).toString());
        for (Map.Entry<String, List<Long>> entry : queue.entries.entrySet()) {
            editor.putString(entry.getKey(), new JSONArray(entry.getValue()).toString());
        }
        boolean saved = editor.commit();
        if (records != null) {
            SharedPreferences.Editor details = records.edit();
            for (String id : records.getAll().keySet()) {
                if (!queue.entries.containsKey(id)) details.remove(id);
            }
            for (String id : updates.keySet()) {
                if (queue.entries.containsKey(id)) details.putString(id, updates.get(id).toString());
            }
            saved &= details.commit();
        }

        if (!saved || registered.size() != nextWindow.size()) {
            throw new IllegalStateException("Reminder persistence or registration failed");
        }
    }

    private boolean deliver(String id, long at) {
        String title = "日程提醒";
        String body = "您有一条日程提醒，请解锁查看。";
        if (records != null) {
            try {
                JSONObject record = updates.get(id);
                if (record == null) record = new JSONObject(records.getString(id, "{}"));
                title = record.optString("title", title);
                body = record.optString("body", "");
                JSONArray following = record.optJSONArray("following");
                if (following != null) {
                    for (int i = 0; i < following.length(); i++) {
                        JSONObject item = following.getJSONObject(i);
                        if (item.getLong("triggerTimestamp") == at) {
                            body = item.optString("body", body);
                            break;
                        }
                    }
                }
            } catch (JSONException e) {
                Log.w(TAG, "Using generic reminder for unreadable calendar details", e);
            }
        }
        return AlarmReceiver.post(context, id, at, title, body);
    }

    private PendingIntent operation(long at, int flags) {
        Intent alarm = new Intent(context, AlarmReceiver.class).setAction(ACTION)
            .setData(Uri.parse("blocko-reminder://wake/" + at)).addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
        return PendingIntent.getBroadcast(context, 0, alarm, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    private void cancel(PendingIntent operation) {
        if (operation == null) return;
        manager.cancel(operation);
        operation.cancel();
    }

    private boolean arm(long at) {
        try {
            PendingIntent operation = operation(at, PendingIntent.FLAG_UPDATE_CURRENT);
            if (canScheduleExact(context)) {
                try {
                    PendingIntent show = PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class),
                        PendingIntent.FLAG_IMMUTABLE);
                    manager.setAlarmClock(new AlarmManager.AlarmClockInfo(at, show), operation);
                    return true;
                } catch (RuntimeException e) {
                    Log.w(TAG, "Alarm clock unavailable, trying an exact wakeup", e);
                }
                try {
                    manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation);
                    return true;
                } catch (RuntimeException e) {
                    Log.w(TAG, "Exact alarm unavailable, using an inexact wakeup", e);
                }
            }
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, operation);
            return true;
        } catch (RuntimeException e) {
            Log.e(TAG, "Cannot register reminder wakeup", e);
            return false;
        }
    }
}
