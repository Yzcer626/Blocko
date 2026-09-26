package com.flexcal.blocko.receiver;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;
import android.util.Log;
import com.flexcal.blocko.plugins.AlarmPlugin;

public class BootReceiver extends BroadcastReceiver {
    private static final String TAG = "BlockoBootReceiver";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        Log.i(TAG, "Received system broadcast for alarm self-healing: " + action);

        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wakeLock = null;
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Blocko:BootReceiverWakeLock");
            wakeLock.acquire(15 * 1000); // 15s maximum for instant scanning
        }

        try {
            AlarmPlugin.rescheduleAllAlarms(context);
            Log.i(TAG, "Self-healing completed successfully on broadcast: " + action);
        } catch (Exception e) {
            Log.e(TAG, "Self-healing failed on broadcast: " + action, e);
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                try {
                    wakeLock.release();
                } catch (Exception ignored) {}
            }
        }
    }
}
