package com.flexcal.blocko.plugins;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import com.flexcal.blocko.receiver.AlarmReceiver;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BlockoAlarm")
public class AlarmPlugin extends Plugin {

    @PluginMethod
    public void scheduleExactAlarm(PluginCall call) {
        String eventId = call.getString("id");
        if (eventId == null) {
            call.reject("Missing id");
            return;
        }
        String title = call.getString("title", "日程提醒");
        String body = call.getString("body", "");
        Long triggerTimestamp = call.getLong("triggerTimestamp");
        if (triggerTimestamp == null) {
            call.reject("Missing timestamp");
            return;
        }

        Context context = getContext();
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (!alarmManager.canScheduleExactAlarms()) {
                call.reject("PERMISSION_DENIED_EXACT_ALARM");
                return;
            }
        }

        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction("com.flexcal.blocko.ACTION_ALARM_TRIGGER");
        intent.putExtra("event_id", eventId);
        intent.putExtra("title", title);
        intent.putExtra("body", body);

        PendingIntent pendingIntent = PendingIntent.getBroadcast(
            context,
            eventId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        alarmManager.setExactAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            triggerTimestamp,
            pendingIntent
        );

        call.resolve();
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
        PendingIntent pendingIntent = PendingIntent.getBroadcast(
            context,
            eventId.hashCode(),
            intent,
            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );

        if (pendingIntent != null) {
            alarmManager.cancel(pendingIntent);
            pendingIntent.cancel();
        }

        call.resolve();
    }
}
