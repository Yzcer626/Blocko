---
globs: "apps/web/**"
---

# 04 - Web / PWA 专项规范

## 1. 存储：OPFS + SQLite Wasm
- 必须基于 **Origin Private File System (OPFS)** 承载 SQLite 数据库文件。
- Wasm 实例必须在独立 Web Worker 中运行，严禁在主线程执行阻塞型 SQL。
- 必须使用 `navigator.locks` (Web Locks API) 或 `BroadcastChannel` 协调多 Tab 读写并发排他锁。

## 2. 体积与 Service Worker (PWA)
- 生产打包体积严控在 8MB 以内（含 Wasm 文件）。
- 静态资产遵循 Cache-First，网络更新采用 Stale-While-Revalidate；配置离线 Manifest。

## 3. 通知降级策略
- 系统未授权或无 HTTPS 时，自动降级为应用内全局 Toast/弹窗与音频提醒。
- 页面失焦或后台休眠时，明确提示 PWA 限制，引导开启权限或使用原生端。