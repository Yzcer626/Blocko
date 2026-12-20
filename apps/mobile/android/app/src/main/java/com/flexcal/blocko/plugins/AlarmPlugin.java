package com.flexcal.blocko.plugins;

import android.Manifest;
import android.app.ActivityManager;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import com.flexcal.blocko.receiver.AlarmReceiver;
import com.flexcal.blocko.receiver.ReminderScheduler;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;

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
    public static final String TAG = "BlockoAlarm";

    @Override
    public void load() {
        super.load();
        AlarmReceiver.notificationsEnabled(getContext());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (!AlarmReceiver.ACTION_OPEN_REMINDER.equals(intent.getAction()) || intent.getData() == null) return;
        String reminderId = intent.getData().getLastPathSegment();
        if (reminderId == null) return;
        JSObject target = new JSObject();
        target.put("reminderId", reminderId);
        target.put("triggerTimestamp", intent.getLongExtra("trigger_timestamp", System.currentTimeMillis()));
        notifyListeners("reminderOpened", target, true);
    }

    @PluginMethod
    public void checkNotificationPermission(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", AlarmReceiver.notificationsEnabled(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        // On a fresh Android 13+ installation areNotificationsEnabled() is false until
        // the first runtime request. Checking it first would skip the permission dialog.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationPermCallback");
            return;
        }
        resolveNotificationPermission(call);
    }

    @PermissionCallback
    private void notificationPermCallback(PluginCall call) {
        resolveNotificationPermission(call);
        if (AlarmReceiver.notificationsEnabled(getContext())) {
            getBridge().execute(() -> {
                try {
                    ReminderScheduler.recover(getContext(), true);
                } catch (RuntimeException e) {
                    Log.e(TAG, "Cannot restore reminders after permission grant", e);
                }
            });
        }
    }

    private void resolveNotificationPermission(PluginCall call) {
        boolean enabled = AlarmReceiver.notificationsEnabled(getContext());
        JSObject ret = new JSObject();
        ret.put("granted", enabled);
        ret.put("needsSettings", !enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Context context = getContext();
        Intent intent = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            boolean enabled = context.getSystemService(NotificationManager.class).areNotificationsEnabled();
            intent = new Intent(enabled ? Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS : Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName())
                .putExtra(Settings.EXTRA_CHANNEL_ID, AlarmReceiver.CHANNEL_ID);
        }
        openSettings(call, intent);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        Context context = getContext();
        Intent intent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            ? new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + context.getPackageName())) : null;
        openSettings(call, intent);
    }

    private void openSettings(PluginCall call, Intent intent) {
        Context context = getContext();
        if (intent != null) {
            try {
                context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
                return;
            } catch (RuntimeException e) {
                Log.w(TAG, "Settings screen unavailable, opening app details", e);
            }
        }
        try {
            context.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + context.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("Unable to open settings", e);
        }
    }

    // ==========================================
    // 2. 原生电池优化白名单
    // ==========================================

    @PluginMethod
    public void checkBatteryOptimization(PluginCall call) {
        Context context = getContext();
        boolean isIgnored = isBatteryOptimizationIgnored(context);
        JSObject ret = new JSObject();
        ret.put("isIgnored", isIgnored);
        call.resolve(ret);
    }

    private static boolean isBatteryOptimizationIgnored(Context context) {
        PowerManager pm = context.getSystemService(PowerManager.class);
        return pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        // Use the user-controlled settings screen; this app does not request a direct exemption.
        openSettings(call, isBackgroundRestricted(getContext())
            ? null : new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
    }

    private static boolean isBackgroundRestricted(Context context) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
            context.getSystemService(ActivityManager.class).isBackgroundRestricted();
    }

    // ==========================================
    // 3. 厂商专属“自启动”引导
    // ==========================================

    @PluginMethod
    public void getDeviceBrandInfo(PluginCall call) {
        JSObject ret = new JSObject();
        String manufacturer = Build.MANUFACTURER != null ? Build.MANUFACTURER : "";
        String brand = Build.BRAND != null ? Build.BRAND : "";
        String model = Build.MODEL != null ? Build.MODEL : "";

        ret.put("manufacturer", manufacturer);
        ret.put("brand", brand);
        ret.put("model", model);
        ret.put("sdkVersion", Build.VERSION.SDK_INT);

        String mLower = manufacturer.toLowerCase(Locale.ROOT);
        String bLower = brand.toLowerCase(Locale.ROOT);

        String displayName = "通用安卓设备";
        String guideText = "请在系统设置中找到【时块】，开启【允许自启动】与【允许后台活动】，并将省电策略设为无限制。";
        boolean hasSpecificSetting = true;

        if (mLower.contains("xiaomi") || bLower.contains("redmi") || bLower.contains("poco")) {
            displayName = "小米 / Redmi (MIUI / HyperOS)";
            guideText = "请在打开的页面中找到【时块】，开启【自启动】开关；建议在应用详情中设置省电策略为【无限制】。";
        } else if (mLower.contains("huawei")) {
            displayName = "华为 (HarmonyOS / EMUI)";
            guideText = "请在【应用启动管理】中找到【时块】，关闭自动管理，并勾选【允许自启动】与【允许后台活动】。";
        } else if (mLower.contains("honor") || bLower.contains("honor")) {
            displayName = "荣耀 (MagicOS)";
            guideText = "请在【应用启动管理】中找到【时块】，开启【允许自启动】和【允许后台活动】。";
        } else if (mLower.contains("oppo") || bLower.contains("realme") || bLower.contains("oneplus")) {
            displayName = "OPPO / Realme / 一加 (ColorOS)";
            guideText = "请在打开的权限页面中找到【时块】，开启【允许自启动】和【允许完全后台活动】。";
        } else if (mLower.contains("vivo") || bLower.contains("iqoo")) {
            displayName = "vivo / iQOO (OriginOS)";
            guideText = "请在【自启动】与【后台高耗电】管理中将【时块】设置为【允许】。";
        } else if (mLower.contains("meizu")) {
            displayName = "魅族 (Flyme)";
            guideText = "请在【后台管理】中将【时块】设置为【保持后台运行】。";
        } else if (mLower.contains("samsung")) {
            displayName = "三星 (One UI)";
            guideText = "请在【电池】设置中将【时块】设为【无限制】（不受省电优化限制）。";
        } else {
            hasSpecificSetting = false;
        }

        ret.put("displayName", displayName);
        ret.put("guideText", guideText);
        ret.put("hasSpecificSetting", hasSpecificSetting);
        call.resolve(ret);
    }

    @PluginMethod
    public void openAutoStartSetting(PluginCall call) {
        Context context = getContext();
        String mLower = Build.MANUFACTURER != null ? Build.MANUFACTURER.toLowerCase(Locale.ROOT) : "";
        String bLower = Build.BRAND != null ? Build.BRAND.toLowerCase(Locale.ROOT) : "";

        List<Intent> candidates = new ArrayList<>();

        if (mLower.contains("xiaomi") || bLower.contains("redmi") || bLower.contains("poco")) {
            candidates.add(new Intent().setComponent(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")));
        } else if (mLower.contains("huawei")) {
            candidates.add(new Intent().setComponent(new ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity")));
            candidates.add(new Intent().setComponent(new ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity")));
        } else if (mLower.contains("honor") || bLower.contains("honor")) {
            candidates.add(new Intent().setComponent(new ComponentName("com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity")));
            candidates.add(new Intent().setComponent(new ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity")));
        } else if (mLower.contains("oppo") || bLower.contains("realme") || bLower.contains("oneplus")) {
            candidates.add(new Intent().setComponent(new ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity")));
            candidates.add(new Intent().setComponent(new ComponentName("com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity")));
            candidates.add(new Intent().setComponent(new ComponentName("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity")));
        } else if (mLower.contains("vivo") || bLower.contains("iqoo")) {
            candidates.add(new Intent().setComponent(new ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity")));
            candidates.add(new Intent().setComponent(new ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity")));
            candidates.add(new Intent().setComponent(new ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.PurviewTabActivity")));
        } else if (mLower.contains("meizu")) {
            candidates.add(new Intent().setComponent(new ComponentName("com.meizu.safe", "com.meizu.safe.permission.SmartBGActivity")));
            candidates.add(new Intent().setComponent(new ComponentName("com.meizu.safe", "com.meizu.safe.permission.PermissionMainActivity")));
        }

        boolean launched = false;
        for (Intent intent : candidates) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                // Package visibility can hide a valid settings activity from queryIntentActivities.
                context.startActivity(intent);
                launched = true;
                break;
            } catch (Exception e) {
                Log.w(TAG, "Candidate intent failed: " + intent.getComponent(), e);
            }
        }

        if (!launched) {
            // 兜底跳转至应用详情页
            try {
                Intent detailIntent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                detailIntent.setData(Uri.fromParts("package", context.getPackageName(), null));
                detailIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(detailIntent);
                Log.i(TAG, "Fallback to app details settings");
                launched = true;
            } catch (Exception e) {
                Log.e(TAG, "Failed fallback to app details", e);
            }
        }

        JSObject ret = new JSObject();
        ret.put("success", launched);
        call.resolve(ret);
    }

    // ==========================================
    // 4. 权限与提醒防漏检综合诊断接口
    // ==========================================

    @PluginMethod
    public void getPermissionDiagnostics(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        ret.put("notificationsEnabled", AlarmReceiver.notificationsEnabled(context));
        ret.put("batteryOptimizationsIgnored", isBatteryOptimizationIgnored(context));
        ret.put("backgroundRestricted", isBackgroundRestricted(context));
        ret.put("canScheduleExactAlarms", ReminderScheduler.canScheduleExact(context));
        ret.put("pendingAlarmsCount", ReminderScheduler.pendingCount(context));
        ret.put("manufacturer", Build.MANUFACTURER);
        ret.put("brand", Build.BRAND);
        ret.put("model", Build.MODEL);
        call.resolve(ret);
    }

    @PluginMethod
    public void syncAlarms(PluginCall call) {
        JSONArray alarms = call.getArray("alarms");
        JSONArray cancelled = call.getArray("cancelled");
        if (alarms == null || cancelled == null) {
            call.reject("Missing alarm batch");
            return;
        }
        try {
            ReminderScheduler.sync(getContext(), alarms, cancelled, call.getBoolean("replace", false));
            call.resolve();
        } catch (Exception e) {
            Log.e(TAG, "Cannot sync reminders", e);
            call.reject("Cannot sync reminders", e);
        }
    }
}
