---
description: Blocko 验收检查点门禁与测试质量规范
globs: "**/*"
---

# 07 - 质量门禁与验收检查点规范 (Quality Gate & Checkpoint Verification)

## 1. 作用范围
本规则适用于全局所有模块开发、自动化测试编写及交付验收流程。

## 2. 验收门禁基线 (Checkpoint Baseline)
在编写、修改代码或进行里程碑交付时，必须严格比对根目录下的 `模块完成验收检查点清单.md`：
- **P0 级核心阻塞项（Blocker）**：必须 100% 验收通过且附带自动化测试，存在任何缺陷一律不得合并交付。
- **阶段里程碑交付**：
  - M1 (Headless Core)：公农历（1900-2100）、节气、节假日调休、RRULE 推演、双模排版运算单元测试覆盖率必须 **≥ 90%**。
  - M2 (PAL & Storage)：SQLite 迁移机制（`PRAGMA user_version`）、CRUD 事务性、损坏备份恢复能力必须通过集成测试。
  - M3 (UI & Canvas)：双模画布 60 FPS 渲染基准测试、Design Tokens 切换无闪烁。
  - M4 (三端集成验证)：Web 端首屏包大小 < 8MB；Windows 桌面常驻内存 < 15MB；Android/iOS 离线自愈与滑动窗口有效性。

## 3. 测试编写铁律 (Testing Principles)
1. **拒绝“虚假通过 (Fake Green)”**：
   - 严禁通过过度 Mock 或编写断言为 `expect(true).toBe(true)` 的无意义测试来应付检查。
   - 核心算法测试必须注入真实极端边界数据（例如：1900 年与 2100 年边界、闰四月双端节点、2 月 29 日按年重复、跨时区夏令时切换点）。
2. **测试分层策略**：
   - `packages/core`：纯单元测试（Vitest），要求极速运行、零网络、零外部 IO。
   - `packages/pal`：契约测试套件（Compliance Test Suite），用于各端 Driver 复用验证。
   - `apps/*`：端侧端到端冒烟测试（Smoke Test）与包体积分析（Bundle Analyzer）。

## 4. 故障注入与恢复性检查
- 数据库升级中断回滚测试。
- 离线网络断开测试。
- 移动端开机广播重放测试。
- 权限被用户永久拒绝时的优雅降级提示。
