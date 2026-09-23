# 时块 (Blocko) 皮肤协议与渲染引擎规范 (v4.6)
> **Layered Temporal Topology & Slot-Driven Skin Protocol**  
> 适用工程：`@blocko/core`, `@blocko/web`, `@blocko/desktop` (Tauri v2)

---

## 1. 核心设计哲学 (Core Axioms)

Blocko 采用**双轨分层时空拓扑引擎**，彻底解耦“日历数据计算”与“视觉排版呈现”：

1. **0 动态代码注入 (Zero-Code Sandbox)**：
   - 皮肤包**严禁携带任何 JS 代码**，仅由配置（`manifest.json`）、样式令牌（`skin.tokens.css`）与静态资产（SVG/Bitmap/9-Slice/Lottie/Rive）组成。
2. **单源实体，独立切片，统一突变**：
   - **实体唯一**：跨日日程在底层仅有一个真实的 [TemporalEntity](file:///d:/Temp/calendar/SKIN_PROTOCOL_SPEC.md#L51)。
   - **归一化切片**：内核将跨日事件自动预拆分为单日切片（[EventSlice](file:///d:/Temp/calendar/SKIN_PROTOCOL_SPEC.md#L68)），并把时间、时长、并发分轨全部转为 `0.0 ~ 1.0` 比率。皮肤无需做任何时间换算。
   - **突变单向流**：所有交互（勾选、延期、删除）通过统一的 [Dispatcher](file:///d:/Temp/calendar/SKIN_PROTOCOL_SPEC.md#L119) 回传内核。
3. **语义零件化与多态预览解耦 (Semantic Primitives & Multi-state Preview)**：
   - 放弃传统硬编码嵌套 DOM，切片拆分为扁平的**原子语义零件（`part-*`）**。
   - 赋予皮肤作者纯通过 CSS 实现**原位卡片膨胀、外置浮层气泡、扑克牌扇形堆叠、SVG 异形裁剪**等任意形态预览的能力。

---

## 2. 皮肤资产包物理结构 (Skin Package Spec)

皮肤包以 `.zip` 归档或目录分发，标准结构如下：

```text
skin-package/
├── manifest.json            # 元数据、视图拓扑声明与预览流派配置
├── skin.tokens.css          # 核心样式、CSS 变量覆盖与语义零件重排规则
├── preview.png              # 皮肤商店展示缩略图 (16:9)
├── assets/                  # 静态图像与矢量剪裁资产
│   ├── shapes.svg           # 自定义外形剪裁库 (<clipPath id="..."> / <maskNode>)
│   ├── slot_bg.svg          # 槽位背景（或 9-Slice 位图）
│   ├── parchment_9slice.png # 手账九宫格切片（可选）
│   ├── urgent_badge.svg     # 紧急状态徽标
│   └── ribbon_start.svg     # 跨日装饰切片
└── animations/              # 矢量交互动效 (Lottie / .lottie / Rive)
    ├── check_burst.lottie   # 打勾完成微动效 (One-shot)
    └── slot_ambient.riv     # 槽位环境微交互状态机 (State Machine)
```

---

## 3. 数据层契约 (Data Contracts)

```typescript
// 1. 物理实体：内核单一事实来源
export interface TemporalEntity {
  id: string;
  title: string;
  excerpt?: string;             // 详细说明/摘要
  start_at: number;             // UTC 毫秒时间戳
  end_at: number;               // UTC 毫秒时间戳
  is_all_day?: boolean;
  type?: "event" | "task";      // 日程 (有时长) 或 待办 (有勾选框)
  status: "pending" | "completed" | "cancelled";
  color?: string;               // 颜色 Token (如 "#FF5722")
  priority?: 0 | 1 | 2 | 3;     // 0 无, 1 低, 2 中, 3 紧急
  tags?: string[];              // 标签分类
  metadata?: Record<string, unknown>;
}

// 2. 渲染切片：单日/单槽归一化几何映射
export interface EventSlice {
  slice_id: string;                 // 切片 ID (如 "evt-001_s1")
  entity: Readonly<TemporalEntity>; // 实体只读引用

  // 拓扑阶段
  phase: "single" | "start" | "middle" | "end";
  is_main: boolean;                 // 是否为主切片 (用于防重复渲染大标题)
  progress: string;                 // 跨日进度 (如 "1/3")

  // 局部几何 (0.0 ~ 1.0)
  geometry: {
    start_ratio: number;            // 开始时间占比
    duration_ratio: number;         // 持续时间占比
    time_text: string;              // 格式化文本 (如 "14:00 - 24:00")
    lane_index: number;             // 碰撞并排轨号 (0, 1...)
    lane_total: number;             // 并发总轨数
  };

  tense: "past" | "now" | "future"; // 时态感知
}

// 3. 槽位容器上下文
export interface SlotContext {
  slot_id: string;                  // 槽位识别码 (如 "2026-10-02")
  start_time: number;
  end_time: number;
  events: EventSlice[];             // 槽位内所有切片
  summary: {
    total: number;
    pending: number;
    has_urgent: boolean;
    is_today: boolean;
    count_load: number;             // 事项数量负载比率 (0.0 ~ 1.0)
    time_load: number;              // 时间占用负载比率 (0.0 ~ 1.0)
  };
}

// 4. 统一交互突变分发
export type SlotAction =
  | { type: "TOGGLE"; id: string }
  | { type: "DELETE"; id: string }
  | { type: "POSTPONE"; id: string; minutes: number }
  | { type: "MOVE"; id: string; target_slot_time: number };

export type Dispatcher = (action: SlotAction) => void;
```

---

## 4. DOM 结构、语义零件与变量注入标准

内核在渲染 DOM 时注入标准化属性（`data-*`）与 CSS 变量，切片内部使用**原子语义零件（`part-*`）**呈现。

### 4.1 槽位容器 DOM (`.blocko-slot`)

```html
<div 
  class="blocko-slot"
  data-slot-id="2026-10-02"
  data-is-today="true"
  data-has-urgent="false"
  style="
    --slot-count-load: 0.6;
    --slot-time-load: 0.42;
    --slot-total-count: 3;
    --slot-pending-count: 1;
  "
>
  <!-- 宏观指示器 (供圆环发光、点阵条使用) -->
  <div class="blocko-slot-indicator"></div>

  <!-- 切片排布轨道 -->
  <div class="blocko-slice-container">
    <!-- 切片挂载于此处 -->
  </div>

  <!-- 槽位宏观概览插槽 (供手账折叠摘要、按天聚合大卡片使用) -->
  <div class="blocko-slot-popover" role="tooltip"></div>
</div>
```

### 4.2 切片 DOM 与原子语义零件 (`.blocko-slice`)

```html
<div 
  class="blocko-slice"
  data-slice-id="evt-99_slice_1"
  data-type="event"
  data-phase="start"
  data-is-main="true"
  data-tense="now"
  data-priority="3"
  data-status="pending"
  data-preview-active="false"
  data-anchor-placement="bottom-right"
  style="
    --start-ratio: 0.583;
    --duration-ratio: 0.417;
    --lane-index: 0;
    --lane-total: 2;
    --entity-color: #FF5722;
    --anchor-x: 140px;
    --anchor-y: 280px;
    --anchor-width: 120px;
    --anchor-height: 48px;
  "
>
  <!-- 零件 1: 跨日阶段指示 -->
  <span class="part-progress" data-value="1/2">1/2</span>

  <!-- 零件 2: 时段显示 (自带拆分好的时间元数据) -->
  <time class="part-time" data-text="14:00 - 24:00" data-start="14:00" data-end="24:00">
    14:00 - 24:00
  </time>

  <!-- 零件 3: 标题与摘要说明 -->
  <span class="part-title">跨日冲刺评审会</span>
  <span class="part-excerpt">评审 Q3 架构演进方案及各模块交付...</span>

  <!-- 零件 4: 优先级与标签 -->
  <i class="part-priority" data-level="3"></i>
  <div class="part-tags">
    <span class="part-tag" data-tag="核心">核心</span>
  </div>

  <!-- 零件 5: 快捷操作切换 (勾选待办) -->
  <button class="part-action-toggle" role="checkbox" aria-label="完成状态切换"></button>

  <!-- 零件 6: 悬浮预览卡片插槽 (支持原位激活或传送门挂载) -->
  <div class="part-preview-card" role="dialog"></div>
</div>
```

> **顶层穿透与溢出保护 (Teleport Host)**：  
> 当切片父级包含 `transform` 或 `overflow: hidden` 时，`position: fixed` 的悬浮气泡会被父容器限制或截断。画布运行时在顶层提供全局宿主：`<div class="blocko-global-preview-host">`。若皮肤配置 `teleport: true`，激活的预览卡片将镜像传送至此顶层容器，彻底免除层级截断烦恼。

---

## 5. 皮肤清单规范 (`manifest.json`)

```json
{
  "$schema": "https://blocko.app/schemas/skin-manifest-v4.6.json",
  "bundle_id": "com.blocko.skin.cyber-ring",
  "version": "4.6.0",
  "meta": {
    "name": "赛博星轨罗盘",
    "author": "Blocko Design Lab",
    "description": "极坐标时空环形排布与霓虹流光主题",
    "preview": "preview.png"
  },
  "navigation": {
    "default_view": "week_ring",
    "supported_views": ["week_ring", "day_linear"],
    "switcher_ui": "system_minimal"
  },
  "views": {
    "week_ring": {
      "temporal_context": { "unit": "day", "window_size": 7, "step_stride": 7 },
      "topology": { "type": "radial_ring", "radius_px": 280, "center_offset": [0, 0] },
      "viewport": {
        "pannable": true,
        "pan_bounds": { "min_x": -500, "max_x": 500, "min_y": -500, "max_y": 500, "damping": 0.2 },
        "zoomable": true,
        "zoom_range": [0.6, 2.0]
      },
      "preview": {
        "layout_archetype": "freeform_canvas",
        "interactive_preview": {
          "trigger": "hover_and_focus",
          "anchor_mode": "slice_relative",
          "teleport": false,
          "offset": [12, 0]
        },
        "shapes": "assets/shapes.svg"
      },
      "animations": {
        "slot_ambient": {
          "engine": "rive",
          "src": "animations/slot_ambient.riv",
          "artboard": "Main",
          "state_machine": "SlotMachine",
          "inputs": {
            "loadRatio": "--slot-time-load",
            "isToday": "data-is-today",
            "hasUrgent": "data-has-urgent"
          }
        },
        "checkbox_complete": {
          "engine": "dotlottie",
          "src": "animations/check_burst.lottie",
          "trigger": "on_toggle_complete",
          "loop": false
        }
      }
    }
  }
}
```

### 5.1 预览流派与关键字段解析

| 字段 | 可选值 | 说明 |
| :--- | :--- | :--- |
| `layout_archetype` | `"linear_flow"` \| `"stack_overlap"` \| `"freeform_canvas"` | 布局形态：自适应竖直列表 / 紧凑重叠推开 / 自由几何画布 |
| `interactive_preview.trigger` | `"hover_and_focus"` \| `"click"` \| `"always_visible"` | 预览触发时机：悬浮与键盘聚焦 / 点击常驻 / 始终完整可见 |
| `interactive_preview.anchor_mode` | `"slice_relative"` \| `"slot_center"` \| `"viewport_dock"` | 锚点基准：切片相对位置 / 槽位居中 / 视口全局侧边停靠栏 |
| `interactive_preview.teleport` | `true` \| `false` | 是否传送至顶层容器挂载，防止被槽位 `overflow: hidden` 裁剪 |
| `shapes` | 路径 (如 `"assets/shapes.svg"`) | 矢量剪裁库，供 CSS `clip-path: url(#id)` 裁剪任意异形撕纸或气泡 |

---

## 6. 皮肤样式与预览渲染实战 (`skin.tokens.css`)

### 6.1 方案 A：就地展开膨胀（In-situ Expansion）
适用于紧凑日程胶囊，鼠标悬停时原地膨胀展开完整摘要：

```css
/* 默认微型切片状态 */
.blocko-slice {
  position: absolute;
  top: calc(var(--start-ratio) * 100%);
  height: 24px;
  width: calc(100% - 8px);
  background: rgba(30, 41, 59, 0.9);
  border-left: 3px solid var(--entity-color);
  border-radius: 4px;
  display: flex;
  align-items: center;
  padding: 0 8px;
  transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  z-index: 1;
}

/* 常态隐藏详细零件 */
.blocko-slice .part-excerpt,
.blocko-slice .part-preview-card {
  display: none;
}

/* 激活态：原地膨胀为卡片预览 (支持悬停、键盘 Tab 聚焦与程序化激活) */
.blocko-slice:is(:hover, :focus-within, [data-preview-active="true"]) {
  z-index: 50;
  height: auto;
  min-height: 80px;
  box-shadow: 0 12px 24px -4px rgba(0, 0, 0, 0.4);
  transform: translateY(-2px) scale(1.02);
}

.blocko-slice:is(:hover, :focus-within, [data-preview-active="true"]) .part-excerpt {
  display: block;
}
```

### 6.2 方案 B：矢量异形浮动气泡（SVG ClipPath 撕纸预览）
适用于手账风格，悬停或聚焦时使用 `shapes.svg` 中的形状剪裁出不规则撕纸便签：

```css
/* 切片仅作为触发热区，由悬浮气泡完全接管预览 */
.scrapbook .blocko-slice:is(:hover, :focus-within, [data-preview-active="true"]) .part-preview-card {
  display: flex;
  flex-direction: column;
  position: absolute;
  left: calc(100% + 8px);
  top: 0;
  width: 240px;
  background: #fdf6e2;
  color: #2c2523;
  padding: 16px;

  /* 引用 shapes.svg 中的撕纸外形 */
  clip-path: url("#torn-paper-shape");
  filter: drop-shadow(4px 6px 12px rgba(0, 0, 0, 0.15));
  animation: popover-fade-in 0.15s ease-out;
  z-index: 100;
}

.scrapbook .part-preview-card .part-title {
  font-weight: 700;
  border-bottom: 1px dashed #d3c4a8;
  padding-bottom: 4px;
}
```

### 6.3 方案 C：扑克牌扇形堆叠展开（Stack Overlap）
适用于空间狭小的桌面挂件或月视图，平常卡片堆叠，悬停或键盘聚焦时层叠推开：

```css
/* 默认底端重叠 */
.stack-mode .blocko-slice {
  position: absolute;
  bottom: 0;
  height: 36px;
  width: 100%;
  transform-origin: bottom center;
  transform: translateY(calc(var(--lane-index) * -6px)) scale(calc(1 - var(--lane-index) * 0.05));
  transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
}

/* 槽位划过或槽位内聚焦时，所有卡片像扑克牌般扇形推开 */
.stack-mode .blocko-slot:is(:hover, :focus-within) .blocko-slice {
  transform: translateY(calc(var(--lane-index) * -42px)) scale(1);
}
```

---

## 7. 质量验收与性能标准 (Verification)

1. **渲染与交互帧率**：
   - 包含 7 个 Slot、每个 Slot 20 条切片时，首帧合成渲染耗时 $\le 16\text{ms}$。
   - 预览触发卡片膨胀或浮层展开时，保持 60fps / 120fps 稳定动效，严禁触发布局重排抖动（Layout Thrashing）。
2. **GPU 负载与省电**：
   - 槽位离开视口时自动冻结 Rive/Lottie 动画，空闲状态 GPU 占用率 $\le 3\%$。
3. **无障碍与焦点保护**：
   - 预览展开后，Tab 键焦点应流畅穿行至详情卡片与操作按键上，符合 WAI-ARIA 规范。