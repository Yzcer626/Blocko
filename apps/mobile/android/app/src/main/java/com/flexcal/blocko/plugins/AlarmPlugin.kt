package com.flexcal.blocko.plugins

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import com.flexcal.blocko.receiver.AlarmReceiver
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "BlockoAlarm")
class AlarmPlugin : Plugin() {

    @PluginMethod
    fun scheduleExactAlarm(call: PluginCall) {
        val eventId = call.getString("id") ?: return call.reject("Missing id")
        val title = call.getString("title") ?: "日程提醒"
        val body = call.getString("body") ?: ""
        val triggerTimestamp = call.getLong("triggerTimestamp") ?: return call.reject("Missing timestamp")

        val context = context
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

        // Check exact alarm permission on Android 12+ (API 31+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (!alarmManager.canScheduleExactAlarms()) {
                call.reject("PERMISSION_DENIED_EXACT_ALARM")
                return
            }
        }

        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = "com.flexcal.blocko.ACTION_ALARM_TRIGGER"
            putExtra("event_id", eventId)
            putExtra("title", title)
            putExtra("body", body)
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context,
            eventId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // Set hardware RTC_WAKEUP exact alarm that penetrates Doze mode
        alarmManager.setExactAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            triggerTimestamp,
            pendingIntent
        )

        call.resolve()
    }

    @PluginMethod
    fun cancelAlarm(call: PluginCall) {
        val eventId = call.getString("id") ?: return call.reject("Missing id")
        val context = context
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = "com.flexcal.blocko.ACTION_ALARM_TRIGGER"
        }
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            eventId.hashCode(),
            intent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )

        if (pendingIntent != null) {
            alarmManager.cancel(pendingIntent)
            pendingIntent.cancel()
        }

        call.resolve()
    }
}
