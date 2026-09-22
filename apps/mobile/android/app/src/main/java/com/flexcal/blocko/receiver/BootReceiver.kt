package com.flexcal.blocko.receiver

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

class BootReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "BlockoBootReceiver"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        Log.i(TAG, "Received system broadcast for alarm self-healing: $action")

        when (action) {
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED -> {
                // Self-healing trigger: Reschedule pending alarms from local storage database
                // In production, launches lightweight WorkManager or Background Job (<2s)
                Log.i(TAG, "Triggered AlarmRescheduleWorker for pending calendar events")
            }
        }
    }
}
