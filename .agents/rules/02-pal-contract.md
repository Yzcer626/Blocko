---
globs: "packages/pal/**"
---

# 02 - 平台抽象层接口契约规范 (PAL Contract)

## 1. 设计原则
1. **纯接口契约**：仅包含 TypeScript `interface`、`type`、抽象基类与通用错误类定义，严禁包含任何端侧私有实现。
2. **跨端平权**：所有接口必须支持 Web、Windows 桌面端与移动端完整实现或优雅降级 (Graceful Degradation)。

## 2. 四大核心契约规范
1. **`IStorageDriver` (统一数据存储)**：
   - 暴露标准 SQL/ORM 接口：`execute`、`query<T>`、`transaction`。
   - 强制包含数据库版本迁移机制：`getSchemaVersion()` 与 `migrate(targetVersion)`，基于 `PRAGMA user_version`。
2. **`INotificationScheduler` (统一系统通知排程)**：
   - 提供 `schedule`、`cancel`、`rescheduleAll` 接口，统一定义异常类型（如 `PermissionDeniedError`）。
3. **`IThemeSandbox` (皮肤沙盒契约)**：
   - 规范皮肤包解压、Manifest 校验与 CSS 变量提取；严格限制执行任何未受审查的脚本。
4. **`IWindowService` (窗口与托盘控制)**：
   - 抽象三态模式（`normal` | `widget` | `pinned`）、托盘最小化与置顶控制；非窗口端优雅空实现 (No-op)。
