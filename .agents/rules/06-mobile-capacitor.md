---
globs: "apps/mobile/**"
---

# 06 - 移动端专项规范 (Android & iOS)

## 1. 核心铁律：零常驻保活
- 严禁前台保活服务 (Foreground Service)、静音音频死循环或 1 像素伪造 Activity；遵守系统原生功耗管理，退出即释放。

## 2. 原生系统调度
- **Android (`apps/mobile/android/`)**：
  - 本地提醒使用 `AlarmManager.setExactAndAllowWhileIdle()` (`RTC_WAKEUP`)。
  - 动态按需申请 `SCHEDULE_EXACT_ALARM` 权限。
  - 实现 `BootReceiver` 监听 `ACTION_BOOT_COMPLETED`，开机无界面快扫 SQLite 重建未来闹钟。
- **iOS (`apps/mobile/ios/`)**：
  - 单 App 上限 64 条通知限制，必须使用**滑动窗口算法**：始终注册未来最早的 60 条通知。
  - 每次恢复前台或日程增删改时重新滑动注册。

## 3. 安全与权限策略
- 敏感密钥使用 Android KeyStore / EncryptedSharedPreferences 与 iOS Keychain。
- 通知与闹钟权限严禁冷启动强制索取，必须在用户开启提醒或首次保存带提醒日程时上下文触发。