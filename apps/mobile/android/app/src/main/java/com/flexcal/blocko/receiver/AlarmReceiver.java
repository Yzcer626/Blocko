package com.flexcal.blocko.receiver;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import com.flexcal.blocko.plugins.AlarmPlugin;

public class AlarmReceiver extends BroadcastReceiver {
    private static final String TAG = "AlarmReceiver";
    public static final String CHANNEL_ID = "blocko_calendar_reminders";

    @Override
    public void onReceive(Context context, Intent intent) {
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wakeLock = null;
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Blocko:AlarmReceiverWakeLock");
            wakeLock.acquire(10 * 1000); // Hold WakeLock for max 10s to guarantee delivery
        }

        try {
            String eventId = intent.getStringExtra("event_id");
            if (eventId == null) {
                Log.w(TAG, "onReceive called without event_id");
                return;
            }
            String title = intent.getStringExtra("title");
            if (title == null || title.isEmpty()) title = "日程提醒";
            String body = intent.getStringExtra("body");
            if (body == null) body = "";

            Log.d(TAG, "onReceive triggered for eventId=" + eventId + ", title=" + title + ", body=" + body);

            NotificationManager notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (notificationManager == null) {
                Log.e(TAG, "NotificationManager is null!");
                return;
            }

            Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = notificationManager.getNotificationChannel(CHANNEL_ID);
                if (channel == null) {
                    channel = new NotificationChannel(
                        CHANNEL_ID,
                        "日程提醒通知",
                        NotificationManager.IMPORTANCE_HIGH
                    );
                    channel.setDescription("时块日程到期提醒");
                    channel.enableVibration(true);
                    channel.setVibrationPattern(new long[]{0, 350, 200, 350});
                    channel.enableLights(true);
                    channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                    channel.setBypassDnd(true);
                    AudioAttributes audioAttributes = new AudioAttributes.Builder()
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .build();
                    channel.setSound(soundUri, audioAttributes);
                    notificationManager.createNotificationChannel(channel);
                }
            }

            Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            PendingIntent contentIntent = null;
            if (launchIntent != null) {
                launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                contentIntent = PendingIntent.getActivity(
                    context,
                    eventId.hashCode(),
                    launchIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
            }

            int iconRes = context.getApplicationInfo().icon;
            if (iconRes == 0) {
                iconRes = android.R.drawable.ic_dialog_info;
            }

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(iconRes)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body.isEmpty() ? title : body))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setSound(soundUri)
                .setVibrate(new long[]{0, 350, 200, 350})
                .setAutoCancel(true);

            if (contentIntent != null) {
                builder.setContentIntent(contentIntent);
                builder.setFullScreenIntent(contentIntent, true);
            }

            notificationManager.notify(eventId.hashCode(), builder.build());
            Log.d(TAG, "Notification successfully displayed: " + title);
            AlarmPlugin.removeAlarmFromPrefs(context, eventId);
        } catch (Exception e) {
            Log.e(TAG, "Error in AlarmReceiver onReceive", e);
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                try {
                    wakeLock.release();
                } catch (Exception ignored) {}
            }
        }
    }
}
