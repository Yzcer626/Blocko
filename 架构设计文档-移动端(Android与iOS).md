# 技术架构设计文档：移动端 (Android 与 iOS) - 时块 (Blocko)

> **文档版本**：v1.0  
> **面向平台**：Android 8.0+ (API 26+) & iOS 15.0+  
> **核心定位**：极速冷启动（P95 $\le 120\text{ms}$）、**彻底零后台常驻（Zero-Background）**、系统硬件级闹钟委托、强电量节约、离线可用的极致高自由度移动日历。

---

## 1. 架构总览与技术选型

### 1.1 技术选型矩阵
- **跨平台核心框架**：**Capacitor 6.x + Svelte 5 / TypeScript**（或统一的 Headless Rust 核心绑定的原生壳工程）
  - *选型理由*：相比 React Native / Flutter 的重型运行环境（包体积大、启动较慢），Capacitor 提供极薄的原生容器通道，配合 Svelte 5 纯静态产物，可将首屏加载时间（TTI）压至 $120\text{ms}$ 以内，且具备 100% 访问底层原生硬件 API 的能力。
- **本地存储引擎**：**SQLite 原生插件**（`@capacitor-community/sqlite`，底层直接调用 Android SQLite 与 iOS FMDB/SQLite3，启用 WAL 模式）。
- **硬件级安全密钥托管**：
  - **Android**：Android KeyStore + EncryptedSharedPreferences (AES-256 GCM)
  - **iOS**：Apple Keychain Services (Secure Enclave 硬件保护)
- **通知与调度核心**：
  - **Android**：`AlarmManager` (`RTC_WAKEUP` 精确闹钟) + `BroadcastReceiver` 系统广播自愈重刷。
  - **iOS**：`UserNotifications.framework` (UNNotificationRequest 64条滑动窗口调度算法)。

### 1.2 移动端双平台分层架构图

```
┌────────────────────────────────────────────────────────────────────────┐
│                   移动端统一 UI 交互层 (Svelte 5 / Tailwind)            │
│  - 触控优化的日/周/月/年视图 (支持手势轻扫、Pinch 缩放、长按拖拽)      │
│  - 移动端画布模式 (单列 Flow 网格自适应，底部抽屉 Bottom Sheet)        │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Capacitor Bridge / Native IPC
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   原生多态能力适配层 (Platform Plugins)                 │
│  ┌─────────────────────────────────┐  ┌─────────────────────────────┐  │
│  │       Android 原生能力扩展      │  │      iOS 原生能力扩展       │  │
│  │ - AndroidAlarmPlugin            │  │ - IOSNotificationPlugin     │  │
│  │ - BootReceiver (开机广播自愈)   │  │ - SlidingWindowQueue (64条) │  │
│  │ - KeyStoreAdapter (硬件密钥)    │  │ - KeychainAdapter           │  │
│  │ - HapticEngine (震动反馈)       │  │ - CoreHaptics (微震动)      │  │
│  └────────────────┬────────────────┘  └──────────────┬──────────────┘  │
└───────────────────┼──────────────────────────────────┼─────────────────┘
                    ▼                                  ▼
┌──────────────────────────────────────┐┌────────────────────────────────┐
│      Android OS 底层系统机制         ││       iOS 底层系统机制         │
│  - AlarmManager + BroadcastReceiver  ││  - UNUserNotificationCenter    │
│    按触发时刻滚动登记                ││    本地预先排期                │
│  - 不依赖常驻进程                    ││  - 不依赖常驻进程              │
└──────────────────────────────────────┘└────────────────────────────────┘
```

---

## 2. 移动端核心架构与“零后台通知引擎”专项设计

移动端最大的技术壁垒是：**国内魔改 Android 系统的激进杀后台、iOS 严苛的后台冻结策略，以及用户对电量发热的高度敏感。**

### 2.1 Android 端：系统闹钟与持久化提醒队列

1. **提交与续排**：`BlockoAlarm.syncAlarms` 将提醒交给 `ReminderScheduler`。Android 保存所有提醒档位，每个重复档位预计算最多 60 个触发时刻。`AlarmManager` 只登记最近 60 个不同时间，同一时刻共用一次唤醒。到点后 `AlarmReceiver` 按提醒 ID 分别通知，并为后续时刻补位，不依赖 WebView 或常驻服务。重复序列用完前仍需打开应用续排。
2. **重启与恢复**：首次解锁前可读的设备保护存储只保留提醒 ID、时间和迁移标记，日程内容留在凭据保护存储。`LOCKED_BOOT_COMPLETED` 恢复队列，未解锁时只显示通用文案。解锁开机、应用更新、时间或时区变化、授予精确闹钟权限后重新登记。前台从 IndexedDB 读取日程再核对，移除已删除、已完成或取消的提醒。
3. **迟到处理**：恢复时只补发队列中仍未消费、迟到不超过 1 小时的提醒。点击通知使用原触发时刻定位场次。已送达的提醒不会因解锁或重新校准再次发送；过期提醒不会改成新的正点提醒。
4. **权限与限制**：Android 13 起使用日历应用的 `USE_EXACT_ALARM`，并按需请求通知权限；Android 12 / 12L 使用 `SCHEDULE_EXACT_ALARM`。不能精确排期时降级为非精确唤醒。关机期间、系统强行停止应用、通知或通知类别被关闭、厂商限制启动等情况下不能保证准时显示。强行停止后需用户重新打开应用。可在「系统设置与提醒诊断」中检查权限并重新校准。

### 2.2 iOS 端：64 条滑动窗口本地调度算法（Sliding Window Algorithm）
1. **iOS 系统硬限制破解**：
   - iOS 的 `UNUserNotificationCenter` 规定单个 App 最多只能注册 **64 个排期通知**。若用户创建了大量循环日程，盲目注册将导致后续提醒被系统静默抛弃。
2. **64 槽位滑动窗口调度算法**：
   - 调度器维护一个由当前时间往后 14~30 天的动态优先级队列。
   - 每次用户保存日程、打开应用或关闭应用进入挂起态时，调度器执行一次滑动对齐：
     1. 清理过去已失效的排期通知。
     2. 将未来即将发生的最紧急的 **60 条提醒** 注册进系统。
     3. 预留 **4 个紧急动态槽位** 用于即时创建的短平快日程。
   - 此处为设计目标；当前仓库仅包含 `SlidingScheduler.swift`，没有可构建的 iOS 宿主工程。不能将 Android 的验证结果视为 iOS 到达率。

### 2.3 移动端触控与排版交互适配（UX Adapters）
- **手势引擎**：针对移动端小屏幕，封装基于 Pointer Events 的弹性手势识别器，支持捏合缩放（Pinch-to-Zoom）调整日历格子密度、长按震动（Haptics）浮起拖拽贴纸便签。
- **动态软键盘避让**：使用原生 ResizeObserver 与 WindowInsets API，保证新建日程弹窗在移动端虚拟键盘弹出时，输入区域平滑向上推移，不发生视口遮挡。

---

## 3. 安全、隐私与合规实践

### 3.1 移动端安全沙盒与密钥保护
- **Android**：采用 Android KeyStore Provider 生成非对称密钥对，对 SQLite 本地数据库私密字段进行 AES-GCM-256 加密。私钥受硬件 TEE（可信执行环境）保护，Root 手机也无法轻易导出。
- **iOS**：数据库加密秘钥直接存入 iOS Keychain，设置访问权限为 `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`，随设备硬件加密协同保护。

### 3.2 离线 DLC 皮肤静态沙盒
- 手机端下载的 `.skin` 统一解压至 App 沙盒目录（Android `context.getFilesDir()`, iOS `Documents/skins/`）。
- 绝不使用外部公共存储（避免 Android 动态申请 `MANAGE_EXTERNAL_STORAGE` 导致的审核拒审风险），严格符合 Google Play 与 Apple App Store 审核准则。

---

## 4. 移动端 (Android 与 iOS) 源码与工程目录结构

```text
apps/mobile/
├── android/                         # [Android 原生壳工程 (Gradle/Kotlin)]
│   ├── app/src/main/
│   │   ├── AndroidManifest.xml      # 注册 BOOT_COMPLETED 与精准闹钟权限声明
│   │   ├── java/com/flexcal/blocko/
│   │   │   ├── MainActivity.kt      # Capacitor 原生容器主入口
│   │   │   ├── receiver/
│   │   │   │   ├── AlarmReceiver.kt # 硬件 RTC_WAKEUP 闹钟精准触发与横幅展示
│   │   │   │   └── BootReceiver.kt  # 监听开机/时区变更自愈重刷本地闹钟队列
│   │   │   ├── security/
│   │   │   │   └── KeyStoreHelper.kt# Android KeyStore 硬件 AES 密钥管理
│   │   │   └── plugins/
│   │   │       └── AlarmPlugin.kt   # 暴露给前端 JS 的精准时钟注册桥接插件
│   │   └── res/                     # 启动图、通知小图标、提示音频资源
│   └── build.gradle
│
├── ios/                             # [iOS 原生壳工程 (Xcode/Swift)]
│   └── App/
│       ├── App/
│       │   ├── AppDelegate.swift    # 声明通知委托与后台刷新逻辑
│       │   ├── ViewController.swift # Capacitor 容器加载与安全区域适配
│       │   ├── Notification/
│       │   │   └── SlidingScheduler.swift # 64 槽位滑动窗口本地调度算法核心实现
│       │   ├── Security/
│       │   │   └── KeychainHelper.swift   # iOS Keychain 硬件密钥持久化保护
│       │   └── Plugins/
│       │       └── NotificationPlugin.swift # 暴露给前端 JS 的滑动窗口调度桥接
│       └── Info.plist               # 权限声明与后台处理配置
│
├── src/                             # [移动端跨平台前端]
│   ├── main.ts                      # 移动端纯组装式轻量主入口 (<200行，页面可见性监听与调度)
│   ├── style.css                    # 移动端专用竖屏模拟与安全区 (env(safe-area-inset-*)) 样式
│   ├── adapters/                    # 移动端平台适配器实现 (PAL)
│   │   ├── mobile-storage.adapter.ts# @capacitor-community/sqlite 原生数据库桥接
│   │   ├── mobile-sliding-scheduler.ts # 64 槽位滑动窗口排期调度核心算法
│   │   └── mobile-haptics.adapter.ts# 原生触感震动与微交互适配器
│   └── modules/                     # [高内聚单一职责功能模块]
│       ├── template.ts              # 移动端沉浸式状态栏与视窗骨架 HTML 模板
│       ├── event-store.ts           # 本地持久化存取与移动端种子生成
│       ├── calendar-state.ts        # 运行时应用状态 (CalendarAppContext) 与纯日期计算
│       ├── calendar-views.ts        # 移动端日/周/月/年多矩阵渲染管线与 Handlers 回调
│       ├── event-modal.ts           # 底部/半屏日程表单弹窗控制器与通知调度
│       └── services.ts              # 移动端滑动窗口调度器单例导出
├── capacitor.config.ts              # Capacitor 跨端配置文件
├── vite.config.ts
└── package.json
```

### 4.1 高内聚低耦合解耦准则
- **入口纯粹化**：移动端 `main.ts` 严格压缩至 166 行，负责监听应用前后天切换 (`visibilitychange`) 并调用 `rebalance()`，杜绝混入具体矩阵排版。
- **视图与调度隔离**：周视图/月视图的触控与日历格渲染收敛于 `calendar-views.ts`，通知调度交由 `services.ts` 中的滑动窗口调度器统一管理。

