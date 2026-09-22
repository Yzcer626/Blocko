---
trigger: glob
description: apps/mobile 移动端 (Android / iOS Capacitor 工程) 开发规范
globs: "apps/mobile/**"
---

# 06 - 移动端 (Android & iOS) 专项开发规范 (Mobile Guidelines)

## 1. 作用范围
本规则严格适用于 `apps/mobile/**` 目录下的所有前端、Capacitor 插件及原生 Kotlin/Swift 代码。

## 2. 核心铁律：零常驻保活 (Zero Background Daemon)
1. **严禁任何保活行为**：
   - 严禁编写恶性保活 Foreground Service、静音音频假死循环或 1 像素伪造前台 Activity。
   - 必须完全遵守现代 Android (14+) 与 iOS (17+) 的功耗管理规范，做到“应用关闭即完全释放”。

## 3. Android 唤醒与通知自愈策略 (`apps/mobile/android/`)
1. **硬件闹钟唤醒**：
   - 本地日程提醒必须使用 `AlarmManager.setExactAndAllowWhileIdle()` 并指定 `RTC_WAKEUP` 模式。
   - 申请并在运行时动态检查 `SCHEDULE_EXACT_ALARM` 权限；如未授权，友好引导用户前往系统设置放行。
2. **开机自愈广播**：
   - 必须实现 `BootReceiver` 监听 `ACTION_BOOT_COMPLETED`。
   - 设备开机后，在后台无界面执行一次对本地 SQLite 数据库的快速扫描，重新向系统注册所有未来的硬件闹钟。

## 4. iOS 64 条通知滑动窗口算法 (`apps/mobile/ios/`)
1. **滑动窗口排程机制**：
   - iOS 系统限制单 App 最多注册 64 条未触发的 `UNNotificationRequest`。
   - 移动端排程调度器必须实现“滑动窗口算法”：按触发时间正序排列，始终仅向 iOS 注册未来最早的 **60 条** 通知（预留 4 条给临时即时提醒）。
   - 每次应用从后台恢复到前台（`appStateChange: active`）或增删改日程时，自动重新计算滑动窗口并向前滚动注册。

## 5. 原生安全与权限
1. **密钥隔离**：
   - 密码、备份对称加密密钥等必须存储在 Android KeyStore / EncryptedSharedPreferences 与 iOS Keychain。
2. **权限申请时机**：
   - 通知权限与精确闹钟权限严禁在冷启动首屏强制索取；必须在用户“首次创建带提醒的日程”或“开启提醒开关”时上下文触发索权（Contextual Permission Request）。