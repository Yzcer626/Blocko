# 08 - Git 提交与版本发布规范

## 1. 提交结构 (Conventional Commits)
```text
<type>(<scope>): <subject>

[body: 简明说明完成的子任务清单]
```

## 2. 常用 Type 与 Scope
- **Type**：`feat` (新特性), `fix` (修复), `perf` (性能优化), `refactor` (重构), `test` (测试), `docs` (文档), `chore` (工程维护)。
- **Scope**：`core`, `calendar`, `rrule`, `pal`, `ui`, `canvas`, `web`, `desktop`, `mobile` 等。
- **Breaking Changes**：重大破坏性变更在 Type/Scope 后加 `!` 或在 Footer 标注 `BREAKING CHANGE:`。

## 3. 提交颗粒度铁律
1. **二级大点聚合提交**：严格以《[项目开发计划文档](file:///d:/Dev/Project/AI/Blocko/项目开发计划文档.md)》的**二级模块大点**为提交单元（如 `feat(core): complete 2.1 domain models and status machine`）。
2. **禁止碎片化与过度堆积**：严禁针对三级细微任务频繁零散 commit，也严禁多个大点杂糅在一起。
3. **提交前先验**：代码必须通过构建、TS 类型检查和单测后再执行聚合提交。
4. **禁止无效占位**：严禁 `wip`, `temp`, `save`, `update` 等空洞 commit。

## 4. 忽略与敏感资产禁令
严禁提交以下资产到仓库：
- `node_modules/`, `.pnpm-store/`, `dist/`, `build/`, `.turbo/`, `.vite/`
- Rust/Tauri `target/`，Android/iOS 本地 SDK 配置 (`local.properties`, `Pods/`, `*.apk`, `*.ipa`)
- 环境变量与私钥 (`.env`, `*.keystore`, `*.jks`, `*.p12`, `*.key`)
- 本地调试 SQLite 数据库 (`*.db`, `*.sqlite`) 及系统元数据 (`.DS_Store`, `Thumbs.db`)
