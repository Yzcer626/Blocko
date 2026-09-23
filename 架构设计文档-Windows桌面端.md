# 技术架构设计文档：Windows 桌面端 - 时块 (Blocko)

> **文档版本**：v1.0  
> **面向平台**：Windows 10 / Windows 11 (x64 / ARM64)  
> **核心定位**：极轻量常驻（内存 $< 15\text{MB}$）、微秒级冷启动（$\le 120\text{ms}$）、桌面微型悬浮挂件、硬件级系统计划任务与原生通知。

---

## 1. 架构总览与技术选型

### 1.1 技术选型矩阵
- **底层宿主框架**：**Tauri 2.0 (Rust Core + 操作系统原生 WebView2)**
  - *选型理由*：相比 Electron 动辄 100MB+ 安装包与 150MB+ 内存占用，Tauri 安装包仅约 10MB，空闲常驻内存 $< 15\text{MB}$，与 PRD 极致轻量性能指标完美吻合。
- **渲染前端**：Svelte 5 + TypeScript + Vite
- **数据库**：**原生 SQLite (通过 Rust `rusqlite` 绑定，启用 WAL 模式与 mmap 内存映射)**
- **数据加密**：Windows 原生 **DPAPI (Data Protection API)** 保护本地敏感密钥与 SQLCipher 秘钥
- **系统通知与任务调度**：Windows 原生 WinRT Toast Notification + **Windows Task Scheduler API (任务计划程序)**

### 1.2 架构分层图

```
┌────────────────────────────────────────────────────────────────────────┐
│                        桌面视图层 (Webview2 / Svelte 5)                 │
│  - 主窗口视图 (全周期日历 + 双模画布)                                  │
│  - 悬浮微窗挂件 (Mini Floating Window, 置顶/无边框/穿透)               │
│  - 快捷输入呼出条 (Quick Capture Bar, Win+Alt+C 全局热键唤醒)          │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ IPC (Tauri Commands / Events)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                      Tauri Rust 宿主能力层 (Rust Engine)               │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ Windows 原生扩展模块                                              │  │
│  │ - TrayManager: 系统托盘图标、上下文菜单、最小化到托盘守护        │  │
│  │ - HotkeyService: 全局快捷键注册 (RegisterHotKey)                  │  │
│  │ - TaskSchedulerProxy: 交互 Windows 计划任务 API，实现免进程常驻唤醒│  │
│  │ - NativeToastService: WinRT Toast 交互通知 (带稍后提醒/完成按钮) │  │
│  │ - SecurityDPAPI: 基于当前 Windows 用户凭据加解密数据密钥          │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                   │                                    │
│                                   ▼                                    │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ 本地原生存储引擎 (rusqlite)                                       │  │
│  │ - WAL 模式高并发读写、预编译 SQL 缓存、增量备份与版本平滑迁移     │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. 核心模块与 Windows 专属特性设计

### 2.1 多窗口与桌面微窗挂件系统（Mini Widget & Windowing）
1. **多窗口架构设计**：
   - `main`: 主窗口，展示完整画布与日历控制台。
   - `widget`: 悬浮微型挂件窗口，尺寸限制在 $320 \times 480\text{px}$，可固定于屏幕右下角/边缘。
   - `quick_add`: 全局热键唤醒的居中快捷录入小框。
2. **窗口特性配置（Rust 端控制）**：
   - 使用 Win32 API (`SetWindowPos`, `SetWindowLongPtr`) 实现窗口无边框透明（Acrylic/Mica 磨砂材质效果）、鼠标穿透（可选）与始终置顶（Always on Top）。
   - 窗口位置、贴边停靠状态持久化保存于本地配置中，启动即恢复。

### 2.2 零后台常驻与计划任务通知引擎（Zero-Background Engine for Windows）
Windows 平台支持两种模式：**托盘常驻极简模式** 与 **纯关闭零进程唤醒模式**。
1. **托盘轻量常驻模式（默认）**：
   - 用户关闭窗口时，并不退出应用，而是隐藏窗口到系统托盘，内存占用释放至 $< 15\text{MB}$。
   - 后台轻量线程基于最小堆（Min-Heap）维护近期日程定时器，到点触发 WinRT Toast。
2. **免进程计划任务唤醒机制（可选终极省电模式）**：
   - 若用户彻底退出进程（退出托盘），Rust 端通过 `ITaskService`（Windows 计划任务 COM 接口）向系统注册预定时刻的轻量触发任务：
     ```powershell
     blocko.exe --trigger-notification <event_id>
     ```
   - Windows 核心系统服务到期自动拉起极简命令行模式，仅弹窗发送系统原生横幅并播放提示音，耗时 $< 50\text{ms}$ 后立即退出，真正做到 0 进程后台守护。

### 2.3 硬件级安全保护（DPAPI 密钥托管）
- 采用 Windows DPAPI (`CryptProtectData` / `CryptUnprotectData`)：
  - 用户的数据库主密钥使用当前登录用户的 Windows 登录凭据通过硬件 TPM 模块直接加密。
  - 杜绝传统桌面软件将数据库密钥明文硬编码于注册表或本地 `.env` 文件的安全隐患。

### 2.4 官方 DLC 皮肤离线装配与文件校验
- 皮肤存储于 Windows 沙盒目录：`%APPDATA%\Blocko\skins\`。
- 解压前进行完整 ECC 签名验证，解压过程使用 Rust 原生 `zip` 库过滤危险扩展名与非法路径字符，防御 Windows 特有的保留文件名（如 `CON`, `PRN`, `AUX` 等）。

---

## 3. Windows 桌面端源码与工程目录结构

```text
apps/desktop-windows/
├── src-tauri/                       # [Rust 核心原生工程]
│   ├── Cargo.toml                   # Rust 依赖声明 (rusqlite, windows-rs, keyring 等)
│   ├── tauri.conf.json              # Tauri 窗口与安全权限配置 (WebView2, 托盘, 权限沙盒)
│   └── src/
│       ├── main.rs                  # 桌面端主进程入口与 CLI 唤醒参数分发
│       ├── commands/                # 暴露给前端 Webview 的 IPC 调用指令
│       │   ├── event_cmd.rs         # 日程增删改查 IPC 桥接
│       │   ├── window_cmd.rs        # 悬浮挂件贴边、置顶、透明度切换
│       │   └── theme_cmd.rs         # 皮肤包本地验签与解压
│       ├── win32/                   # Windows 操作系统原生能力交互
│       │   ├── scheduler.rs         # ITaskService 计划任务注册 (免常驻后台唤醒)
│       │   ├── toast.rs             # WinRT Toast 原生横幅通知驱动
│       │   ├── dpapi.rs             # Windows DPAPI 本地凭据加密与硬件 TPM 保护
│       │   ├── tray.rs              # 系统托盘图标、右键菜单、双击呼出主界面
│       │   └── hotkey.rs            # Win32 RegisterHotKey 全局快捷键挂钩
│       └── storage/
│           ├── mod.rs
│           └── native_sqlite.rs     # rusqlite 连接池、WAL 配置与版本迁移
├── src/                             # [桌面前端界面]
│   ├── main.ts                      # 桌面端纯组装式轻量主入口 (<200行，挂载与全局 Win+Alt+C 快捷键分发)
│   ├── style.css                    # 桌面专用全局样式 (Mica/Acrylic 磨砂质感与阴影)
│   ├── adapters/                    # 桌面端原生适配器实现 (PAL)
│   │   ├── tauri-storage.adapter.ts # 调用 Rust 原生 rusqlite 的统一存储适配器
│   │   ├── tauri-notify.adapter.ts  # 托盘/原生 Toast 调度适配器
│   │   └── tauri-window.adapter.ts  # 控制当前窗口置顶、mini-widget/标准大窗形态切换
│   └── modules/                     # [高内聚单一职责功能模块]
│       ├── template.ts              # 桌面端主骨架 HTML 模板
│       ├── event-store.ts           # 桌面端本地存储驱动、Schema 校验与种子恢复
│       ├── calendar-state.ts        # 运行时应用状态 (CalendarAppContext) 与纯日期计算
│       ├── calendar-views.ts        # 日/周/月/年多矩阵渲染管线与 Handlers 回调
│       ├── event-modal.ts           # 桌面日程表单弹窗控制器与通知联动
│       └── services.ts              # 桌面窗口适配器与通知适配器单例导出
├── index.html
├── vite.config.ts
└── package.json
```

### 4.1 高内聚低耦合解耦准则
- **入口纯粹化**：桌面端 `main.ts` 严格保持在 200 行以内，将大段内联 CSS、复杂 DOM 模板下沉到 `style.css` 与 `modules/`。
- **IPC 与业务解耦**：所有窗口双模（320x480 微窗 / 主工作台）通过 `services.ts` 中的 `windowAdapter` 多态调用，不与日历矩阵直接交织。

