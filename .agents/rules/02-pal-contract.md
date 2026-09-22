---
description: packages/pal 平台抽象层契约与接口规则
globs: "packages/pal/**"
---

# 02 - 平台抽象层接口契约规范 (Platform Abstraction Layer Contract)

## 1. 作用范围
本规则严格适用于 `packages/pal/**` 目录下的所有文件。

## 2. 设计原则 (Design Principles)
1. **纯接口契约 (Interface-Only)**：
   - 本包原则上仅包含 TypeScript `interface`、`type`、抽象基类及通用错误类定义。
   - 严禁在此包中提供具体的各端私有实现（如 Tauri IPC 封装、Capacitor Plugin 调用、OPFS 句柄等，这些实现应当留在 `apps/*` 中）。
2. **跨端平权 (Cross-Platform Parity)**：
   - 定义的所有接口必须能在 Web、Windows 桌面端、移动端（Android/iOS）上被完整实现或优雅降级（Graceful Degradation）。

## 3. 四大核心契约必须保持稳定
1. **`IStorageDriver` (统一数据存储契约)**：
   - 抽象底层 SQLite 操作，统一暴露基于 SQL/ORM 的执行接口：`execute(sql, params)`, `query<T>(sql, params)`, `transaction(fn)`。
   - 必须强制包含数据库版本管理机制：`getSchemaVersion(): Promise<number>` 与 `migrate(targetVersion): Promise<void>`，采用 `PRAGMA user_version`。
2. **`INotificationScheduler` (统一系统通知排程契约)**：
   - 抽象各端本地通知：`schedule(notification: LocalNotification): Promise<string>`、`cancel(id: string): Promise<void>`、`rescheduleAll(events: CalendarEvent[]): Promise<void>`。
   - 必须统一异常类型（如 `PermissionDeniedError`, `QuotaExceededError`）。
3. **`IThemeSandbox` (皮肤沙盒契约)**：
   - 规范皮肤包的解压、Manifest 校验与 CSS 变量提取：`parsePackage(blob: ArrayBuffer): Promise<ParsedTheme>`。
   - 必须定义严格的安全校验契约：禁止注入任何未经沙箱审查的 JS 脚本。
4. **`IWindowService` (窗口与托盘控制契约)**：
   - 抽象桌面端/移动端窗口行为：`setWindowMode('normal' | 'widget' | 'pinned')`、`minimizeToTray()`、`toggleAlwaysOnTop(enable: boolean)`。
   - 在不支持多窗口的 Web 端或移动端，提供空操作（No-op）或页面级拟真视图切换。
