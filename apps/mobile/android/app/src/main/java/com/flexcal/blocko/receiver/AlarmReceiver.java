package com.flexcal.blocko.receiver;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import com.flexcal.blocko.MainActivity;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class AlarmReceiver extends BroadcastReceiver {
    private static final String TAG = "AlarmReceiver";
    private static final ExecutorService WORKER = Executors.newSingleThreadExecutor();
    public static final String CHANNEL_ID = "blocko_calendar_reminders";
    public static final String ACTION_OPEN_REMINDER = "com.flexcal.blocko.OPEN_REMINDER";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ReminderScheduler.ACTION.equals(intent.getAction())) return;
        // An intent is only a wakeup. The queue, not stale PendingIntent extras, determines what is due.
        recoverAsync(context, goAsync(), false);
    }

    static void recoverAsync(Context context, PendingResult result, boolean force) {
        Context app = context.getApplicationContext();
        PowerManager.WakeLock lock = app.getSystemService(PowerManager.class)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Blocko:ReminderDelivery");
        lock.acquire(10000);
        WORKER.execute(() -> {
            try {
                ReminderScheduler.recover(app, force);
            } catch (RuntimeException e) {
                Log.e(TAG, "Reminder recovery failed", e);
            } finally {
                result.finish();
                if (lock.isHeld()) lock.release();
            }
        });
    }

    public static boolean notificationsEnabled(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = manager.getNotificationChannel(CHANNEL_ID);
            if (channel == null) {
                channel = new NotificationChannel(CHANNEL_ID, "日程提醒通知", NotificationManager.IMPORTANCE_HIGH);
                channel.setDescription("时块日程到期提醒");
                channel.enableVibration(true);
                channel.setVibrationPattern(new long[]{0, 350, 200, 350});
                channel.enableLights(true);
                channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
                manager.createNotificationChannel(channel);
            }
            if (channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return manager.areNotificationsEnabled();
    }

    static boolean post(Context context, String id, long time, String title, String body) {
        try {
            if (!notificationsEnabled(context)) return false;
            Intent open = new Intent(context, MainActivity.class).setAction(ACTION_OPEN_REMINDER)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .setData(new Uri.Builder().scheme("blocko-reminder").authority("open").appendPath(id).build())
                .putExtra("trigger_timestamp", time);
            PendingIntent content = PendingIntent.getActivity(context, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            if (System.currentTimeMillis() - time >= 60000) {
                title = "补发 · " + title;
                body = "原提醒时间 " + android.text.format.DateFormat.format("HH:mm", time);
            }
            Notification notification = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(context.getApplicationInfo().icon)
                .setContentTitle(title).setContentText(body).setWhen(time)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body.isEmpty() ? title : body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setContentIntent(content).setAutoCancel(true).build();
            // Use the whole reminder ID, not its hash: simultaneous reminders must not overwrite each other.
            context.getSystemService(NotificationManager.class).notify(id, 0, notification);
            Log.d(TAG, "Posted reminder at " + time);
            return true;
        } catch (RuntimeException e) {
            Log.e(TAG, "Unable to post reminder", e);
            return false;
        }
    }
}
