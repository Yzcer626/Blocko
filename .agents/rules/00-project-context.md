---
description: Blocko 全局项目上下文、架构哲学与通用工程规范
globs: "**/*"
---

# 00 - 全局项目上下文与通用工程规范 (Project Context & Engineering Guidelines)

## 1. 项目定位与核心哲学
- **应用名称**：时块 (Blocko)
- **产品定位**：轻量级、高自由度、模块化、无广告骚扰的跨平台本地日历应用。
- **核心哲学**：
  1. **离线优先 (Offline-First)**：所有核心数据必须完备存储在端侧本地 SQLite（或 OPFS SQLite），严禁强制联网登录才能使用。
  2. **核心内核下沉 (Headless Core)**：公农历运算、节假日调休、RFC 5545 RRULE、排版计算完全沉淀于无界面纯 TS 核心。
  3. **平台抽象多态适配 (PAL Pattern)**：存储、系统通知、窗口与系统调用统一通过接口隔离，业务逻辑绝不直接穿透调用平台专属 API。
  4. **极致轻量与节制**：严格控制安装包体积、首屏资源与内存常驻，杜绝无意义的后台轮询。

## 2. Monorepo 工程结构与边界约束
项目采用 `pnpm` workspace 构建，代码仓库组织如下：
```text
blocko-calendar/
├── packages/
│   ├── core/                        # 核心无界面引擎 (纯 TS，无 DOM / 无 Native 依赖)
│   ├── ui/                          # 跨端通用 UI 组件库 (Svelte / DOM / OffscreenCanvas)
│   └── pal/                         # 平台抽象层规范 (接口定义与契约)
├── apps/
│   ├── web/                         # 网页端 / PWA (OPFS + Service Worker)
│   │   ├── src/
│   │   │   ├── adapters/            # 平台接口适配器实现 (WebNotification, WebWindow, 内置皮肤等)
│   │   │   ├── modules/             # 视图与业务解耦模块 (state, store, views, modal, settings, template)
│   │   │   ├── style.css            # 独立提取的应用全局视觉样式
│   │   │   └── main.ts              # 纯组装式轻量主入口 (<250行)
│   ├── desktop-windows/             # Windows 桌面端 (Tauri 2.0 Rust + Webview)
│   │   ├── src/
│   │   │   ├── adapters/            # 桌面平台适配器 (TauriWindow, TauriNotification)
│   │   │   ├── modules/             # 视图与业务解耦模块 (state, store, views, modal, services, template)
│   │   │   ├── style.css            # 桌面端专属样式
│   │   │   └── main.ts              # 桌面端组装入口 (<200行)
│   └── mobile/                      # 移动端 (Android / iOS Capacitor / WebView 工程)
│       ├── src/
│       │   ├── adapters/            # 移动端滑动窗口排期调度适配器
│       │   ├── modules/             # 移动端解耦模块 (state, store, views, modal, services, template)
│       │   ├── style.css            # 移动端竖屏与安全区样式
│       │   └── main.ts              # 移动端组装入口 (<200行)
```

### 依赖关系铁律
- `packages/core`：**底层基础**，绝不允许引用 `packages/ui`、`packages/pal` 或任何 `apps/*`。
- `packages/pal`：**纯契约定义**，仅定义 Interface，不包含私有平台实现。
- `packages/ui`：可引用 `packages/core` 与 `packages/pal`，不允许依赖具体的 `apps/*`。
- `apps/*`：组装 `core`、`ui` 并提供自身平台的 `pal` 具体实现。

## 3. 高内聚低耦合与应用入口防膨胀规范 (High Cohesion & Low Coupling Standard)
为杜绝代码堆积于入口文件导致的高度耦合、难以维护与单测盲区，各端工程必须严格遵守以下准则：

1. **入口文件纯粹化 (Main Entry as pure Assembler)**：
   - 各端 `apps/*/src/main.ts` **仅承担依赖注入、DOM挂载、顶层生命周期与全局快捷键分发**职责。
   - **硬性行数约束**：任何 `main.ts` 文件代码规模**严禁超过 300 行**；大段内联 CSS、静态 HTML 标记、复杂业务表单与算法必须立即下沉剥离。
2. **样式分离与构建管道协同**：
   - 严禁在 TS/JS 源码中使用大型模板字符串拼装内联 `<style>` 标签；必须独立为 `style.css`，由 Vite/打包工具进行标准化静态分析与 HMR。
3. **高内聚子模块划分范式 (Cohesive Modules)**：
   各端 `src/modules/` 遵循以下职能收敛：
   - `template.ts`：纯静态骨架 DOM / 视图容器标记常量（零逻辑）。
   - `event-store.ts`：本地存储持久化驱动、数据 Schema 校验与种子恢复（高内聚于数据层）。
   - `calendar-state.ts`：应用运行时状态契约（`CalendarAppContext`）与时间纯工具函数。
   - `calendar-views.ts`：日/周/月/年多矩阵与历法详情渲染管线，通过 `Handlers` 回调解耦视图和控制流。
   - `event-modal.ts`：独立封装日程表单的验证、保存、编辑回显与删除交互控制器。
   - `services.ts`：平台服务实例（PAL 适配器单例）的注入与导出中心。
4. **单向依赖流**：
   - `main.ts` -> `modules/*` -> `adapters/*` / `@blocko/*`；模块之间避免反向侵入引用，状态变更由统一回调驱动。

## 4. 文档权威性与决策依据
遇到需求争议或架构方案时，必须遵循以下优先级：
1. `架构设计文档-总览.md`
2. 对应端的专项架构文档 (`架构设计文档-Web网页端.md` / `架构设计文档-Windows桌面端.md` / `架构设计文档-移动端(Android与iOS).md`)
3. `模块完成验收检查点清单.md`
4. `产品需求文档 (PRD)：轻量级高自由度模块化日历应用 (Blocko).md`
5. `项目开发计划文档.md`

严禁未经确认私自引入重量级依赖（如 Moment.js, Electron, Heavy ORM 等）。

## 5. 研发节奏与 Git 提交时机 (Development Cadence & Commit Timing)
- **研发推进依据**：严格按照《[项目开发计划文档](file:///d:/Dev/Project/AI/Blocko/项目开发计划文档.md)》第 2 节的 WBS 任务分解逐步推进。
- **提交触发时机**：以**二级模块大点**为唯一标准提交单元（如完成 `1.1 Monorepo 工作区搭建`、`1.2 跨包构建与单测链路`、`2.1 统一领域实体与状态机契约` 等）。
- **执行准则**：
  1. **禁止碎片化提交**：严禁针对 1.1.1、1.1.2 等三级细微任务反复零碎提交。
  2. **禁止过度堆积**：严禁跨越多个大点累积混合成一个臃肿的提交。
  3. **质量先验**：每个二级大项下的所有子任务开发完毕，并通过构建、类型检查与单测验证后，严格遵循 [08-git-guidelines.md](file:///d:/Dev/Project/AI/Blocko/.agents/rules/08-git-guidelines.md) 的规范完成一次聚合提交，再推进下一大项。

## 6. 用户决策升级与权限索取触发机制 (Escalation & Authorization Gate)
AI 在自主执行过程中，**严禁自行推断、越权修改或静默绕过**以下场景。一旦触发，**必须暂停当前操作，主动向用户说明背景、可选方案与潜在风险，等待用户明确决策或授权**：

1. **涉及外部网络、敏感凭证与高危环境变动**：
   - 依赖项变更：需要新增未经 PRD/架构文档预先声明的第三方 NPM/Rust/原生依赖包时。
   - 敏感凭证与签名：涉及 Apple Developer Team ID、Android Keystore 签名配置、Google Play / App Store 开发者证书或环境变量注入时。
   - 具有破坏性的系统命令：涉及全局安装、修改宿主系统注册表/系统任务、强行清空本地数据目录等高危命令时。
2. **核心架构与契约变更 (Breaking Architecture Changes)**：
   - 数据模型与数据库重大破坏：修改已有核心表结构（如 `CalendarEvent` 核心字段）、变更 `PRAGMA user_version` 迁移方向导致无法向前兼容时。
   - PAL 跨端抽象契约改动：调整 `IStorageDriver`、`INotificationScheduler` 等跨端基础接口，可能破坏某一目标端时。
   - 偏离已定架构路线：例如提议用 Electron 代替 Tauri，或用重量级后端服务替代本地离线优先模式时。
3. **关键里程碑交付验收 (Milestone Acceptance)**：
   - 当完成《项目开发计划文档》中某个一级模块（如完成整个“模块一：Monorepo 工程基础设施”）或完成第 7 节全场景质量验收门禁时，必须向用户进行里程碑阶段性验收汇报。
4. **端侧物理权限与受控策略**：
   - 当遇到 Windows 原生系统任务调度器授权、Android 动态申请 `SCHEDULE_EXACT_ALARM` 权限或 iOS 通知授权被系统拒绝需要引导策略时，需向用户报备行为表现。


