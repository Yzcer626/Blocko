---
globs: "apps/desktop-windows/**"
---

# 05 - Windows 桌面端专项规范 (Tauri 2.0 + Rust)

## 1. 性能指标
- 托盘静默或挂件常驻时，内存控制在 **15MB 以下**，冷启动 **<0.5s**。
- 基于 Tauri 2.0 + 原生 WebView2，严禁引入 Electron 等重型壳体。

## 2. Rust 后端与系统集成
- 原生 SQLite (rusqlite/C 绑定) 开启 `WAL` 模式及 `PRAGMA synchronous = NORMAL;`。
- 本地敏感信息（备份密钥）调用 Windows **DPAPI** 加密。
- 支持三态窗口：完整窗口 (`normal`)、无边框桌面微窗 (`widget`)、系统托盘悬浮 (`tray flyout`)。
- 进程退出时由 Rust 将紧急日程注入 **Windows Task Scheduler**（任务计划程序）兜底唤起轻量通知，杜绝恶性后台死循环。

## 3. IPC 安全
- 所有前端 `invoke` 指令在 Rust 端强类型反序列化与边界合法性校验，严禁直接拼接原生命令行。