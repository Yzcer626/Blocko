---
trigger: glob
description: apps/web 网页端与 PWA 宿主应用开发规范
globs: "apps/web/**"
---

# 04 - Web / PWA 端专项开发规范 (Web Host Guidelines)

## 1. 作用范围
本规则严格适用于 `apps/web/**` 目录下的所有文件。

## 2. 存储规范：OPFS + SQLite Wasm
1. **高性能本地存储**：
   - 必须采用 **Origin Private File System (OPFS)** 承载 SQLite 数据库文件，以保证百万级数据下的查询性能与原子事务。
   - SQLite Wasm 实例必须运行在独立的 Web Worker 中，严禁在主线程直接执行阻塞型 SQL 查询。
2. **多 Tab 排队与排他锁**：
   - OPFS 底层对同一文件具有排他性写锁。必须基于 `Web Locks API` (`navigator.locks`) 或 `BroadcastChannel` 协调多标签页的读写访问，防止数据库文件被锁死崩溃。

## 3. 体积控制与离线缓存 (PWA)
1. **轻量极致体积**：
   - 生产打包体积严控在 8MB 以内（含 Wasm 文件）。
   - 图标、字体等静态资产按需异步加载或 Base64 内联超轻量矢量图标。
2. **Service Worker 策略**：
   - 静态资源遵循 **Cache-First**，网络更新使用 Stale-While-Revalidate。
   - 离线清单（Manifest）完备配置，支持一键安装为系统 PWA 独立窗口。

## 4. 通知降级与受控体验
1. **Notification API 与降级策略**：
   - 当浏览器授权被拒绝、处于非 HTTPS 环境或宿主系统不支持时，通知排程必须自动降级为应用内全局 Toast/弹窗与音频提醒。
   - 页面失焦或处于后台且标签页休眠时，明确提示用户 PWA 限制，引导开启系统通知权限或使用桌面端/移动端。