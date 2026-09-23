---
globs: "{packages/ui/**,apps/**}"
---

# 03 - UI 表现层与前端规范 (Svelte 5 & Canvas)

## 1. 表现层技术栈要求 (Svelte 5 Runes)
- 响应式状态：使用 `$state()`、`$state.raw()`。
- 衍生计算：使用 `$derived()`、`$derived.by()`。
- 副作用生命周期：使用 `$effect()`、`$effect.pre()`。
- 组件属性传参：使用 `$props()` 解构及类型注解。
- 严禁混用 Svelte 3/4 旧语法（如 `let count` / `$:`）。

## 2. 双模画布渲染规范
- **Flow 智能网格**：基于 CSS Grid/Flex 或轻量 DOM，支持 48/96 格细粒度吸附与自适应流式排版。
- **自由无界画布**：复杂贴纸、移动与缩放 (Pan & Zoom) 统一由 Canvas / OffscreenCanvas 渲染，严禁堆砌成千上万个 DOM 节点。
- **帧率控制**：交互必须稳定在 60 FPS 以上，计算委托给 `@blocko/core` 完成后以微任务/帧动画更新。

## 3. Design Tokens 与样式隔离
- **禁止硬编码颜色**：必须使用语义化 CSS 变量（如 `var(--blocko-bg-primary)`、`var(--blocko-card-radius)`）。
- **样式隔离**：组件样式维持 Scoped，主题通过 `:root` 或沙盒容器属性选择器注入。