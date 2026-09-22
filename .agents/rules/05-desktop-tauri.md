---
trigger: glob
description: apps/desktop-windows Windows 桌面端 (Tauri 2.0 + Rust) 开发规范
globs: "apps/desktop-windows/**"
---

# 05 - Windows 桌面端专项开发规范 (Windows Desktop Guidelines)

## 1. 作用范围
本规则严格适用于 `apps/desktop-windows/**` 目录下的所有前端及 Rust 后端代码。

## 2. 内存常驻与极速启动指标
1. **常驻内存控制**：
   - 托盘静默常驻或微窗状态下，内存占用必须严格控制在 **15MB 以下**。
   - 严禁引入庞大的 Chromium 依赖（如 Electron）；全面依托 Tauri 2.0 + 原生 WebView2。
2. **冷启动性能**：
   - 冷启动时间要求在 **0.5 秒** 以内，窗口预渲染后优雅淡入展示。

## 3. Rust 后端与原生系统服务 (Native Subsystems)
1. **存储引擎**：
   - 使用原生 SQLite (C 绑定或 rusqlite) 并开启 `WAL (Write-Ahead Logging)` 模式，启用 `PRAGMA synchronous = NORMAL;` 优化高频写入。
   - 本地敏感信息（如备份解密密钥）必须调用 Windows **DPAPI (Data Protection API)** 加密存储。
2. **窗口模式多态切换**：
   - 支持三态平滑切换：
     - **完整窗口 (Normal Mode)**：常规多栏日历视图。
     - **桌面挂件微窗 (Mini Widget Mode)**：无边框、半透明磨砂、自由吸附于桌面四角或贴边隐藏。
     - **系统托盘悬浮窗 (Tray Flyout)**：点击托盘图标瞬时呼出今日待办快照。
3. **系统任务计划器兜底通知 (Task Scheduler Integration)**：
   - 当用户完全退出 Blocko 进程时，Rust 后端必须将近期紧急提醒注册到 Windows Task Scheduler（任务计划程序）。
   - 闹钟到达时由系统计划任务唤起独立的极简通知进程，绝不采用恶性后台死循环轮询。

## 4. Tauri IPC 通信安全规范
- 所有前端向 Rust 发送的命令（`invoke`）必须在 Rust 端进行强类型结构体反序列化与边界合法性校验。
- 严禁拼接原生命令行执行字符串，严防路径穿越攻击。