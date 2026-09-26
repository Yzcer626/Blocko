package com.flexcal.blocko.plugins;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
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
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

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
    private static final String PREF_ALARMS = "blocko_alarms_store";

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

    // ==========================================
    // 1. 系统通知与权限诊断
    // ==========================================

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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                return pm.isIgnoringBatteryOptimizations(context.getPackageName());
            }
        }
        return true;
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        Context context = getContext();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null && !pm.isIgnoringBatteryOptimizations(context.getPackageName())) {
                    try {
                        Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                        intent.setData(Uri.parse("package:" + context.getPackageName()));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    } catch (Exception ex) {
                        Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(fallback);
                    }
                }
            }
            call.resolve();
        } catch (Exception e) {
            Log.w(TAG, "requestIgnoreBatteryOptimizations failed or not allowed", e);
            call.resolve();
        }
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

        String mLower = manufacturer.toLowerCase();
        String bLower = brand.toLowerCase();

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
        PackageManager pm = context.getPackageManager();
        String mLower = Build.MANUFACTURER != null ? Build.MANUFACTURER.toLowerCase() : "";
        String bLower = Build.BRAND != null ? Build.BRAND.toLowerCase() : "";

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
            candidates.add(new Intent().setComponent(new ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.FakeActivity")));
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
                List<ResolveInfo> list = pm.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY);
                if (list != null && !list.isEmpty()) {
                    context.startActivity(intent);
                    launched = true;
                    Log.i(TAG, "Launched OEM autostart setting via: " + intent.getComponent());
                    break;
                }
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
        boolean notificationsEnabled = NotificationManagerCompat.from(context).areNotificationsEnabled();
        boolean batteryOptimizationsIgnored = isBatteryOptimizationIgnored(context);

        boolean canScheduleExact = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                canScheduleExact = am.canScheduleExactAlarms();
            }
        }

        int pendingCount = 0;
        try {
            SharedPreferences sp = context.getSharedPreferences(PREF_ALARMS, Context.MODE_PRIVATE);
            long now = System.currentTimeMillis();
            for (Map.Entry<String, ?> entry : sp.getAll().entrySet()) {
                try {
                    JSONObject json = new JSONObject((String) entry.getValue());
                    if (json.getLong("triggerTimestamp") > now) {
                        pendingCount++;
                    }
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}

        JSObject ret = new JSObject();
        ret.put("notificationsEnabled", notificationsEnabled);
        ret.put("batteryOptimizationsIgnored", batteryOptimizationsIgnored);
        ret.put("canScheduleExactAlarms", canScheduleExact);
        ret.put("pendingAlarmsCount", pendingCount);
        ret.put("manufacturer", Build.MANUFACTURER);
        ret.put("brand", Build.BRAND);
        ret.put("model", Build.MODEL);
        call.resolve(ret);
    }

    // ==========================================
    // 5. 本地硬件时钟调度（AlarmManager）与原生持久化
    // ==========================================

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

        Context context = getContext();
        boolean ok = scheduleExactAlarmInternal(context, eventId, title, body, triggerTimestamp);
        if (ok) {
            saveAlarmToPrefs(context, eventId, title, body, triggerTimestamp);
            call.resolve();
        } else {
            call.reject("Failed to schedule alarm on hardware RTC");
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
        cancelAlarmInternal(context, eventId);
        removeAlarmFromPrefs(context, eventId);
        call.resolve();
    }

    // ==========================================
    // 静态底层调度方法（供插件及 BootReceiver 开机/时区自愈调用）
    // ==========================================

    public static boolean scheduleExactAlarmInternal(
        Context context,
        String eventId,
        String title,
        String body,
        long triggerTimestamp
    ) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return false;

        long delayMs = triggerTimestamp - System.currentTimeMillis();
        Log.d(TAG, "scheduleExactAlarmInternal id=" + eventId + ", title=" + title + ", time=" + triggerTimestamp + ", delayMs=" + delayMs);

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

        // 绑定硬件 RTC：使用 setAlarmClock 达到最高硬件优先级，彻底穿透 Doze，锁屏显示系统闹钟小图标
        try {
            AlarmManager.AlarmClockInfo alarmClockInfo = new AlarmManager.AlarmClockInfo(triggerTimestamp, showPendingIntent);
            alarmManager.setAlarmClock(alarmClockInfo, pendingIntent);
            Log.d(TAG, "Alarm registered to hardware RTC via setAlarmClock, delayMs=" + delayMs);
            return true;
        } catch (Exception e1) {
            Log.w(TAG, "setAlarmClock failed, falling back to setExactAndAllowWhileIdle", e1);
        }

        try {
            alarmManager.setExactAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                triggerTimestamp,
                pendingIntent
            );
            Log.d(TAG, "Alarm registered via setExactAndAllowWhileIdle, delayMs=" + delayMs);
            return true;
        } catch (Exception e2) {
            Log.w(TAG, "setExactAndAllowWhileIdle failed, falling back to setAndAllowWhileIdle", e2);
            try {
                alarmManager.setAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    triggerTimestamp,
                    pendingIntent
                );
                Log.d(TAG, "Alarm registered via setAndAllowWhileIdle");
                return true;
            } catch (Exception e3) {
                Log.e(TAG, "All alarm schedule attempts failed", e3);
                return false;
            }
        }
    }

    public static void cancelAlarmInternal(Context context, String eventId) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;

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
    }

    public static void saveAlarmToPrefs(Context context, String id, String title, String body, long triggerTimestamp) {
        try {
            SharedPreferences sp = context.getSharedPreferences(PREF_ALARMS, Context.MODE_PRIVATE);
            JSONObject json = new JSONObject();
            json.put("id", id);
            json.put("title", title);
            json.put("body", body);
            json.put("triggerTimestamp", triggerTimestamp);
            sp.edit().putString(id, json.toString()).apply();
            Log.d(TAG, "Persisted alarm record: " + id + ", time=" + triggerTimestamp);
        } catch (Exception e) {
            Log.e(TAG, "Failed to persist alarm record", e);
        }
    }

    public static void removeAlarmFromPrefs(Context context, String id) {
        try {
            SharedPreferences sp = context.getSharedPreferences(PREF_ALARMS, Context.MODE_PRIVATE);
            sp.edit().remove(id).apply();
            Log.d(TAG, "Removed alarm record: " + id);
        } catch (Exception e) {
            Log.e(TAG, "Failed to remove alarm record", e);
        }
    }

    /**
     * 系统事件自愈：开机或时区变化时，瞬间扫描所有未过期日程，重新向系统硬件 AlarmManager 批量注册
     */
    public static void rescheduleAllAlarms(Context context) {
        try {
            SharedPreferences sp = context.getSharedPreferences(PREF_ALARMS, Context.MODE_PRIVATE);
            Map<String, ?> all = sp.getAll();
            long now = System.currentTimeMillis();
            int rescheduled = 0;
            int expired = 0;
            SharedPreferences.Editor editor = sp.edit();

            for (Map.Entry<String, ?> entry : all.entrySet()) {
                try {
                    String raw = (String) entry.getValue();
                    JSONObject json = new JSONObject(raw);
                    long triggerTimestamp = json.getLong("triggerTimestamp");
                    String id = json.getString("id");
                    String title = json.optString("title", "日程提醒");
                    String body = json.optString("body", "");

                    if (triggerTimestamp > now) {
                        scheduleExactAlarmInternal(context, id, title, body, triggerTimestamp);
                        rescheduled++;
                    } else {
                        editor.remove(entry.getKey());
                        expired++;
                    }
                } catch (Exception e) {
                    Log.w(TAG, "Failed parsing stored alarm: " + entry.getKey(), e);
                }
            }
            editor.apply();
            Log.i(TAG, "Self-healing: rescheduled " + rescheduled + " active alarms, cleaned " + expired + " expired alarms");
        } catch (Exception e) {
            Log.e(TAG, "Failed to self-heal alarms", e);
        }
    }
}
