---
description: Git 提交规范与版本标签控制规则 (Conventional Commits)
globs: "**/*"
---

# 08 - Git 提交与版本发布规范 (Git Commit & Release Guidelines)

## 1. 作用范围
本规则适用于全局所有 Git 提交操作（包括 AI 自动生成的 Commit Message 建议及开发者手动提交）、分支合并与版本 Tag 发布流程。

## 2. 提交信息结构 (Commit Format)
严格遵循 **[约定式提交规范 (Conventional Commits 1.0.0)](https://www.conventionalcommits.org/)**。

提交信息由 **Header（必填）**、**Body（可选）** 和 **Footer（可选）** 组成，段落之间必须保留一个空行：

```text
<type>(<scope>): <subject>

[body]

[footer]
```

### 2.1 Header 规则（单行，限长 72 字符）
- **格式**：`<type>(<scope>): <subject>`
- **冒号约束**：`: ` 后面必须保留一个空格。
- **Subject 规范**：
  - 使用祈使句/动词原形（如 `add`、`fix`、`remove`，避免使用 `added`、`fixing`、`修复了`）。
  - 首字母小写，结尾不得包含句号（`.`）。
  - 精炼直接，准确说明改动的行为核心。

### 2.2 Type（改动类型，必填）
| Type | 说明 | SemVer 影响 | 示例 |
| :--- | :--- | :--- | :--- |
| **`feat`** | 增加新功能、新特性 | MINOR | `feat(calendar): support lunar leap month calculation` |
| **`fix`** | 修复 Bug 或缺陷 | PATCH | `fix(rrule): resolve byday parsing error on last weekday` |
| **`perf`** | 性能优化代码变动 | PATCH / 无 | `perf(canvas): reduce offscreen canvas redraw frequency` |
| **`refactor`** | 代码重构（不增加新功能，也不修复 Bug） | 无 | `refactor(pal): extract unified storage error types` |
| **`docs`** | 仅涉及文档变动（README、设计文档等） | 无 | `docs: update windows packaging instructions` |
| **`style`** | 代码格式调整（空格、分号、格式化等，不影响运行） | 无 | `style: reformat according to prettier rules` |
| **`test`** | 增加、修改单元测试或集成测试 | 无 | `test(core): add edge-case tests for 1900-2100 dates` |
| **`chore`** | 构建配置、依赖更新、辅助脚本或日常维护变动 | 无 | `chore: upgrade tauri to version 2.0.0` |
| **`ci`** | CI/CD 流程配置文件与脚本变动 | 无 | `ci: add github action for automated release` |

### 2.3 Scope（影响范围，建议针对 Monorepo 精确标注）
推荐采用模块名称或子包名：
- 核心包：`core`, `calendar`, `rrule`, `layout`, `model`
- 接口与 UI：`pal`, `ui`, `canvas`, `theme`, `widget`
- 各端应用：`web`, `desktop`, `mobile`, `android`, `ios`
- 全局：若涉及全局通配改动，可省略 Scope。

### 2.4 Breaking Changes（破坏性变更）
当引入不兼容旧版本数据或 API 的重大变更时，必须触发 MAJOR 版本升级，有两种标注方式：
1. **感叹号**：在 Type 或 Scope 后紧跟 `!`（如 `feat(core)!: change storage migration contract`）。
2. **Footer 标注**：在 Footer 中显式以 `BREAKING CHANGE:` 开头详细说明破坏原因与迁移指南。

---

## 3. 版本发布与 Git Tag 规则
1. **严格区分 Commit 与 Tag 职责**：
   - **日常业务提交**：禁止在 Header 开头写版本号（如 ❌ `v1.2.0: fix bug`）。
   - **发布专用 Commit**：统一使用 `chore(release)`（如 `chore(release): bump version to 1.3.0`）。
2. **Git Tag 命名规范**：
   - 正式发布版统一以小写 `v` 开头：`v1.0.0`、`v1.3.0`。
   - 预发布版本带后缀：`v1.3.0-beta.1`、`v1.3.0-rc.2`。
   - 必须使用附注标签（Annotated Tag）：
     ```bash
     git tag -a v1.0.0 -m "Release v1.0.0: Initial release of Blocko calendar core and apps"
     ```

---

## 4. 核心提交原则与颗粒度要求 (Commit Granularity)
1. **按计划文档大点聚合提交（里程碑阶段性提交）**：
   - **严格禁止零碎提交**：不得针对 1.1.1、1.1.2 这种三级细微任务反复产生琐碎 commit。
   - **以大点为提交单元**：严格以《[项目开发计划文档](file:///d:/Dev/Project/AI/Blocko/项目开发计划文档.md)》中的**二级模块大点**为单位（如 `1.1 Monorepo 工作区搭建`、`1.2 跨包构建与单测链路`、`2.1 统一领域实体与状态机契约` 等）。每完整完成一个大点下的所有子任务，并通过验证后，进行一次结构完备的 Git 提交。
   - **提交信息格式示例**：
     ```text
     feat(infra): complete 1.1 monorepo workspace setup

     - Configure pnpm-workspace.yaml for packages/* and apps/*
     - Setup strict tsconfig.base.json and path aliases
     - Integrate ESLint 9 (Flat Config), Prettier and svelte plugin
     - Setup Husky, lint-staged and commitlint workflow
     ```
     ```text
     feat(core): implement 2.1 domain models and status machine

     - Define CalendarEvent, Category and CanvasBlock types
     - Add Zod validation schemas for input boundaries
     - Implement event status transitions (TENTATIVE -> CONFIRMED -> COMPLETED/CANCELLED)
     ```
2. **说明“Why & What”**：
   - Subject 明确指明对应的任务编号与大点名称（如 `complete 1.1 monorepo workspace setup`）。
   - Body 使用无序列表简明罗列该大点下完成的具体子项，清晰体现交付范围。
3. **严禁无意义占位符**：
   严禁提交 `wip`, `fix bug`, `update`, `temp`, `save` 等无语义信息。
4. **提交前完整验证**：
   在按大点执行 commit 之前，必须确保该大点下的所有子项均已通过代码质量检查、编译以及相关测试，保持主干/分支每个 commit 节点均处于可运行、健康的状态。

---

## 5. 版本控制忽略规范 (.gitignore 声明原则)

项目严格禁止将以下任何生成的文件、中间构建物或敏感资产提交到 Git 仓库：

1. **依赖包与包管理器缓存 (Dependencies & Caches)**：
   - Monorepo 根目录及子包 `node_modules/`
   - `.pnpm-store/`
   - 各类调试日志文件：`npm-debug.log*`, `yarn-debug.log*`, `pnpm-debug.log*`
2. **构建与编译产物 (Build Outputs)**：
   - 前端/通用输出目录：`dist/`, `build/`, `out/`
   - 工具与增量编译缓存：`.turbo/`, `.vite/`, `*.tsbuildinfo`, `temp/`
3. **Rust & Tauri 编译产物 (Desktop / Tauri v2)**：
   - Rust 编译主目录：`target/`, `apps/desktop/src-tauri/target/`
   - 中间备份与临时文件：`**/*.rs.bk`
4. **移动端本地 SDK 与编译缓存 (Mobile / Capacitor - Android & iOS)**：
   - Android：`local.properties`（包含个人本地 Android SDK 路径）、`.gradle/`、`build/`、`*.apk`、`*.aab`
   - iOS：`Pods/`、`xcuserdata/`、`build/`、`*.ipa`
5. **环境隐私与签名密钥 (Environment & Secrets)**：
   - 环境变量文件：`.env`, `.env.local`, `.env.*.local`（仅提交 `.env.example`）
   - 签名证书与私钥：`*.keystore`, `*.jks`, `*.p12`, `*.key`, `*.pem`, `*.mobileprovision`
6. **本地测试数据库与运行时日志 (Runtime Data & Logs)**：
   - 本地调试 SQLite 数据库：`*.db`, `*.sqlite`, `*.sqlite3`
   - 运行时日志：`logs/`, `*.log`
7. **IDE 与操作系统垃圾 (IDE & OS Junk)**：
   - 个人 IDE 配置与工程缓存：`.idea/`, `.vscode/*`（允许保留团队共用的 `.vscode/extensions.json` 与 `.vscode/settings.json`）
   - 操作系统元数据：`.DS_Store`, `Thumbs.db`, `desktop.ini`

