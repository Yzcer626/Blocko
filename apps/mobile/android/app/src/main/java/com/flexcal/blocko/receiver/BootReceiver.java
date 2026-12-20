package com.flexcal.blocko.receiver;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        Log.i("BlockoBootReceiver", "Restoring reminder wakeups: " + intent.getAction());
        AlarmReceiver.recoverAsync(context, goAsync(), true);
    }
}
