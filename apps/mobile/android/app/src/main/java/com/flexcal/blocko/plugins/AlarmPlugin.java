package com.flexcal.blocko.plugins;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import androidx.core.app.NotificationManagerCompat;
import com.flexcal.blocko.receiver.AlarmReceiver;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "BlockoAlarm",
    permissions = {
        @Permission(
            strings = { Manifest.permission.POST_NOTIFICATIONS },
            alias = "notifications"
        )
    }
)
public class AlarmPlugin extends Plugin {
    private static final String TAG = "BlockoAlarm";

    @Override
    public void load() {
        super.load();
        createNotificationChannel();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Context context = getContext();
            if (context != null) {
                NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    NotificationChannel channel = nm.getNotificationChannel(AlarmReceiver.CHANNEL_ID);
                    if (channel == null) {
                        channel = new NotificationChannel(
                            AlarmReceiver.CHANNEL_ID,
                            "日程提醒通知",
                            NotificationManager.IMPORTANCE_HIGH
                        );
                        channel.setDescription("时块日程到期提醒");
                        channel.enableVibration(true);
                        channel.setVibrationPattern(new long[]{0, 350, 200, 350});
                        channel.enableLights(true);
                        channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
                        channel.setBypassDnd(true);
                        AudioAttributes audioAttributes = new AudioAttributes.Builder()
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .build();
                        channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), audioAttributes);
                        nm.createNotificationChannel(channel);
                        Log.d(TAG, "Notification channel created: " + AlarmReceiver.CHANNEL_ID);
                    }
                }
            }
        }
    }

    @PluginMethod
    public void checkNotificationPermission(PluginCall call) {
        createNotificationChannel();
        Context context = getContext();
        boolean areEnabled = NotificationManagerCompat.from(context).areNotificationsEnabled();
        JSObject ret = new JSObject();
        ret.put("granted", areEnabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        createNotificationChannel();
        Context context = getContext();
        boolean areEnabled = NotificationManagerCompat.from(context).areNotificationsEnabled();
        if (!areEnabled) {
            // 系统全局或应用总通知开关关闭
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("needsSettings", true);
            call.resolve(ret);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (getPermissionState("notifications") != PermissionState.GRANTED) {
                requestPermissionForAlias("notifications", call, "notificationPermCallback");
                return;
            }
        }
        JSObject ret = new JSObject();
        ret.put("granted", true);
        ret.put("needsSettings", false);
        call.resolve(ret);
    }

    @PermissionCallback
    private void notificationPermCallback(PluginCall call) {
        Context context = getContext();
        boolean areEnabled = NotificationManagerCompat.from(context).areNotificationsEnabled();
        boolean permGranted = getPermissionState("notifications") == PermissionState.GRANTED;
        boolean finalGranted = areEnabled && permGranted;
        JSObject ret = new JSObject();
        ret.put("granted", finalGranted);
        ret.put("needsSettings", !areEnabled);
        Log.d(TAG, "Notification permission callback: granted=" + finalGranted);
        call.resolve(ret);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Context context = getContext();
        try {
            Intent intent = new Intent();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
            } else {
                intent.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.fromParts("package", context.getPackageName(), null));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            Log.e(TAG, "Failed to open notification settings", e);
            call.reject("Cannot open settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        Context context = getContext();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null && !pm.isIgnoringBatteryOptimizations(context.getPackageName())) {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    intent.setData(Uri.parse("package:" + context.getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                }
            }
            call.resolve();
        } catch (Exception e) {
            Log.w(TAG, "requestIgnoreBatteryOptimizations failed or not allowed", e);
            call.resolve();
        }
    }

    private Long getLongCompat(PluginCall call, String name) {
        Object val = call.getData().opt(name);
        if (val instanceof Number) {
            return ((Number) val).longValue();
        }
        if (val instanceof String) {
            try {
                return Long.parseLong((String) val);
            } catch (Exception ignored) {}
        }
        return null;
    }

    @PluginMethod
    public void scheduleExactAlarm(PluginCall call) {
        String eventId = call.getString("id");
        if (eventId == null) {
            call.reject("Missing id");
            return;
        }
        String title = call.getString("title", "日程提醒");
        String body = call.getString("body", "");
        Long triggerTimestamp = getLongCompat(call, "triggerTimestamp");
        if (triggerTimestamp == null) {
            Log.e(TAG, "scheduleExactAlarm missing triggerTimestamp! data=" + call.getData());
            call.reject("Missing timestamp");
            return;
        }

        long delayMs = triggerTimestamp - System.currentTimeMillis();
        Log.d(TAG, "scheduleExactAlarm id=" + eventId + ", title=" + title + ", time=" + triggerTimestamp + ", delayMs=" + delayMs);

        Context context = getContext();
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);

        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction("com.flexcal.blocko.ACTION_ALARM_TRIGGER");
        intent.setPackage(context.getPackageName());
        intent.addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
        intent.putExtra("event_id", eventId);
        intent.putExtra("title", title);
        intent.putExtra("body", body);

        PendingIntent pendingIntent = PendingIntent.getBroadcast(
            context,
            eventId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent showIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        PendingIntent showPendingIntent = null;
        if (showIntent != null) {
            showIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            showPendingIntent = PendingIntent.getActivity(
                context,
                eventId.hashCode(),
                showIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
        }

        // 优先使用最高精度的 setAlarmClock，它不仅秒级准时、穿透低电耗 Doze 限制，
        // 而且作为系统级闹钟事件，在后台划掉清理后依然具有极强的系统唤醒特权。
        try {
            AlarmManager.AlarmClockInfo alarmClockInfo = new AlarmManager.AlarmClockInfo(triggerTimestamp, showPendingIntent);
            alarmManager.setAlarmClock(alarmClockInfo, pendingIntent);
            Log.d(TAG, "Alarm successfully set via setAlarmClock, delayMs=" + delayMs);
            call.resolve();
            return;
        } catch (Exception e1) {
            Log.w(TAG, "setAlarmClock failed, falling back to setExactAndAllowWhileIdle", e1);
        }

        try {
            alarmManager.setExactAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                triggerTimestamp,
                pendingIntent
            );
            Log.d(TAG, "Alarm set via fallback setExactAndAllowWhileIdle, delayMs=" + delayMs);
            call.resolve();
        } catch (Exception e2) {
            Log.w(TAG, "setExactAndAllowWhileIdle failed, falling back to setAndAllowWhileIdle", e2);
            try {
                alarmManager.setAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    triggerTimestamp,
                    pendingIntent
                );
                Log.d(TAG, "Alarm set via fallback setAndAllowWhileIdle");
                call.resolve();
            } catch (Exception e3) {
                Log.e(TAG, "All alarm schedule attempts failed", e3);
                call.reject("Failed to schedule alarm: " + e3.getMessage());
            }
        }
    }

    @PluginMethod
    public void cancelAlarm(PluginCall call) {
        String eventId = call.getString("id");
        if (eventId == null) {
            call.reject("Missing id");
            return;
        }
        Context context = getContext();
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);

        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction("com.flexcal.blocko.ACTION_ALARM_TRIGGER");
        intent.setPackage(context.getPackageName());
        PendingIntent pendingIntent = PendingIntent.getBroadcast(
            context,
            eventId.hashCode(),
            intent,
            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );

        if (pendingIntent != null) {
            alarmManager.cancel(pendingIntent);
            pendingIntent.cancel();
            Log.d(TAG, "Alarm cancelled for id=" + eventId);
        }

        call.resolve();
    }
}
