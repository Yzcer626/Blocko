---
trigger: glob
description: packages/ui 及前端表现层开发规范 (Svelte 5 & Canvas)
globs: "{packages/ui/**,apps/**/src/**/*.{svelte,ts,css}}"
---

# 03 - UI 组件库与前端表现层规范 (UI & Presentation Guidelines)

## 1. 作用范围
本规则适用于 `packages/ui/**` 以及所有前端应用层中的 UI 组件、状态管理与样式代码。

## 2. Svelte 5 强制标准 (Runes Mode)
1. **全面使用 Svelte 5 Runes**：
   - 响应式状态声明强制使用 `$state()` 与 `$state.raw()`。
   - 衍生计算属性强制使用 `$derived()` 或 `$derived.by()`。
   - 副作用与生命周期强制使用 `$effect()` 与 `$effect.pre()`。
   - 组件传参强制使用 `$props()` 解构及类型注解。
   - **严禁** 回退编写 Svelte 3/4 的旧语法（如 `let count = 0;` / `$: double = count * 2;`）。

## 3. 双模画布与高性能渲染规范
1. **双模渲染架构**：
   - **Flow 智能网格模式**：基于 CSS Grid/Flex 或轻量 DOM 渲染，支持 48/96 格细粒度吸附与便签自适应重排。
   - **自由无界画布模式**：对于大规模贴纸、复杂日程块移动与缩放（Pan & Zoom），必须使用 `Canvas` / `OffscreenCanvas` 渲染核心，严禁直接堆砌成千上万个 DOM 节点。
2. **手势与帧率保护**：
   - 拖拽与吸附交互帧率必须稳定在 60 FPS 以上，避免高频触发重排（Reflow）。
   - 复杂计算必须委托给 `packages/core` 计算完毕后以微任务/帧动画应用到视图。

## 4. 主题设计体系与样式隔离 (Design Tokens)
1. **统一 Design Tokens**：
   - 严禁在组件内部硬编码具体十六进制颜色值（如 `#ffffff`, `#1a1a1a`）。
   - 全部使用语义化 CSS 变量（如 `var(--blocko-bg-primary)`, `var(--blocko-text-regular)`, `var(--blocko-card-radius)`）。
2. **样式作用域**：
   - 组件内部样式全部维持 Scoped。
   - 主题注入必须通过根节点 `:root` 或沙盒容器属性选择器注入 CSS 变量集。