# 时块 (Blocko) 皮肤协议与渲染引擎规范 (v4.7)
> **Layered Temporal Topology & Tiered Semantic Preview Skin Protocol**  
> 适用工程：`@blocko/core`, `@blocko/ui`, `@blocko/web`, `@blocko/desktop` (Tauri v2), `@blocko/mobile`

---

## 1. 核心设计哲学 (Core Axioms)

Blocko 采用**双轨分层时空拓扑引擎**，彻底解耦“日历数据计算”与“视觉排版呈现”：

1. **0 动态代码注入 (Zero-Code Sandbox)**：
   - 皮肤包**严禁携带任何 JS 代码**，仅由配置（`manifest.json`）、样式令牌（`skin.tokens.css`）与静态资产（SVG/Bitmap/9-Slice/Lottie/Rive）组成。
2. **单源实体，独立切片，统一突变**：
   - **实体唯一**：跨日日程在底层仅有一个真实的 [TemporalEntity](file:///d:/Dev/Project/AI/Blocko/packages/core/src/models/event.ts)。
   - **归一化切片**：内核将跨日事件自动预拆分为单日切片（`EventSlice`），并把时间、时长、并发分轨全部转为 `0.0 ~ 1.0` 比率。皮肤无需做任何时间换算。
   - **突变单向流**：所有交互（勾选、延期、删除）通过统一的 `Dispatcher` 回传内核。
3. **三级语义零件化与多态预览驱动 (Tiered Semantic Primitives & Multi-level Preview Architecture)**：
   - 放弃传统硬编码嵌套 DOM，彻底建立**三级多态交互预览体系**：
     1. **日程级详情预览（Event Detail Preview）**：点击具体日程切片触发，展示该日程的完整字段、操作按钮与备注详情。
     2. **日级与日程列表预览（Day & Day-Agenda Preview in Month View）**：在月视图中点击某日触发，展示该日公历、农历、廿四节气、法定节假日调休状态以及该日的所有日程待办列表。
     3. **月度日程列表预览（Month Agenda Preview in Year View）**：在年视图中点击某月触发，展示该月完成率统计、负荷指标与月度日程汇总清单。
   - **“所有预览怎么显示、排版结构、视觉样式、弹出动画 100% 由具体皮肤包确定”**：
     - 内核与宿主仅向 DOM 注入标准化的状态属性（`data-preview-active="true"`, `data-slot-preview-active="true"`, `data-month-preview-active="true"`）并挂载原子语义零件（`part-*`）。
     - 皮肤包拥有完全的控制权：通过 `manifest.json` 配置锚点定位策略（原位展开、气泡浮窗、底部/侧滑抽屉、视口停靠栏、居中模态卡片等）；通过 `skin.tokens.css` 编写纯 CSS `@keyframes` 弹出动效、背景滤镜、9-Slice 纹理和颜色零件重排。

4. **画布拓扑模式的唯一硬编码契约 (The Sole Hardcoded Canvas Topology Contract)**：
   - **画布引擎原生仅提供三种提前硬编码的时空拓扑驱动器**（详见 [CANVAS_ENGINE_SPEC.md](file:///d:/Dev/Project/AI/Blocko/CANVAS_ENGINE_SPEC.md) §2.1）：
     1. `linear_grid`：笛卡尔坐标 / CSS Grid，标准横纵向流动与行列排布，用于常规日/周/月/年视图；
     2. `radial_ring`：极坐标系 $(\theta, r)$ 环形罗盘，槽位依角度旋转排列，用于赛博罗盘、星轨钟表；
     3. `free_board`：自由二维平面，绝对坐标定位与磁力吸附，用于复古手账、自由拼贴与无限白板。
   - **皮肤唯一可使用的硬编码契约**：
     - 皮肤包**严禁携带任何 JS 动态代码**（Zero-Code Sandbox），其**唯一允许依赖和声明的宿主硬编码能力，便是这三种预置的画布拓扑模式**。
     - 皮肤在 `manifest.json` 的 `views[view_id].topology.type` 中只能且必须指定这三者之一（`"linear_grid" | "radial_ring" | "free_board"`），沙箱校验器 `SkinSecurityScanner` 针对拓扑类型实行严格白名单校验，超出范围的定义会被立即拦截。
     - 除这三种预置拓扑模式外，皮肤包不可假定宿主存在其它任何私有硬编码布局或交互代码；所有视效呈现、卡片外观、9-Slice 纸质质感、弹簧与流光动画、三级语义零件（`part-*`）重排与多态预览，均通过纯 CSS 变量、标准 DOM 属性（`data-*`）和静态资产实现。

---

## 2. 皮肤资产包物理结构 (Skin Package Spec)

皮肤包以 `.zip` 归档或目录分发，标准结构如下：

```text
skin-package/
├── manifest.json            # 元数据、视图拓扑声明与三级预览流派配置
├── skin.tokens.css          # 核心样式、CSS 变量覆盖、原子零件重排与弹出动画
├── preview.png              # 皮肤商店展示缩略图 (16:9，亦可使用 preview.svg)
├── assets/                  # 静态图像与矢量剪裁资产
│   ├── shapes.svg           # 自定义外形剪裁库 (<clipPath id="..."> / <maskNode>)
│   ├── slot_bg.svg          # 槽位背景（或 9-Slice 位图）
│   ├── parchment_9slice.png # 手账牛皮纸/九宫格切片（可选）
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

// 3. 槽位容器上下文 (日级数据契约)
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

// 4. 月份聚合上下文 (月级数据契约，年视图使用)
export interface MonthClusterContext {
  month_id: string;                 // 月份识别码 (如 "2026-09")
  year: number;
  month: number;
  total_events: number;
  completed_events: number;
  completion_rate: number;          // 0.0 ~ 1.0
  events: EventSlice[];             // 当月汇总切片
}

// 5. 统一交互突变与预览分发
export type SlotAction =
  | { type: "TOGGLE"; id: string }
  | { type: "DELETE"; id: string }
  | { type: "POSTPONE"; id: string; minutes: number }
  | { type: "MOVE"; id: string; target_slot_time: number }
  | { type: "PREVIEW_EVENT"; slice_id: string }
  | { type: "PREVIEW_DAY"; slot_id: string }
  | { type: "PREVIEW_MONTH"; month_id: string }
  | { type: "CLOSE_PREVIEW" };

export type Dispatcher = (action: SlotAction) => void;
```

---

## 4. DOM 结构、语义零件与变量注入标准

内核在渲染 DOM 时注入标准化属性（`data-*`）与 CSS 变量，内部所有内容统一使用**原子语义零件（`part-*`）**呈现。

### 4.1 槽位容器与日预览 DOM (`.blocko-slot`)

在月视图或日历网格中，日期单元作为标准槽位容器，并在内部挂载日预览插槽：

```html
<div 
  class="blocko-slot"
  data-slot-id="2026-09-24"
  data-is-today="true"
  data-has-urgent="false"
  data-slot-preview-active="false"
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

  <!-- 【日级预览插槽】：展示当日中国历法详情与该日日程列表 -->
  <div class="part-slot-preview" role="dialog" data-preview-level="day">
    <!-- 零件 1: 公历日期头 -->
    <div class="part-day-header">
      <span class="part-day-date">2026-09-24</span>
    </div>

    <!-- 零件 2: 中国传统历法组合零件 -->
    <div class="part-day-lunar-group">
      <span class="part-day-lunar">农历：八月十四</span>
      <span class="part-day-ganzhi">干支：丙午年 【马】</span>
      <span class="part-day-solarterm">节气：秋分</span>
      <span class="part-day-holiday rest">法定公休放假</span>
    </div>

    <!-- 零件 3: 当日日程待办列表 -->
    <div class="part-day-agenda-list">
      <div class="part-agenda-item" data-slice-id="evt-1" data-status="pending">
        <span class="part-title">架构评审方案汇报</span>
        <time class="part-time">09:00 - 10:00</time>
        <div class="part-tags"><span class="part-tag">工作</span></div>
        <button class="part-action-toggle" role="checkbox"></button>
      </div>
    </div>
  </div>
</div>
```

---

### 4.2 切片 DOM 与日程详情预览 (`.blocko-slice`)

点击具体日程切片时，激活该切片名下的日程详情预览卡片：

```html
<div 
  class="blocko-slice"
  data-slice-id="evt-99_slice_1"
  data-entity-id="evt-99"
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
  <span class="part-progress" data-value="1/2">1/2</span>
  <time class="part-time" data-text="14:00 - 16:00">14:00 - 16:00</time>
  <span class="part-title">跨日冲刺评审会</span>
  <span class="part-excerpt">评审 Q3 架构演进方案及各模块交付...</span>
  <i class="part-priority" data-level="3"></i>
  <div class="part-tags"><span class="part-tag" data-tag="核心">核心</span></div>
  <button class="part-action-toggle" role="checkbox" aria-label="完成状态切换"></button>

  <!-- 【日程级详情预览卡片】：点击或激活时展示完整详情与操作（主语义类 .part-preview-card；内置皮肤亦可兼容包裹 .part-event-detail-preview） -->
  <div class="part-preview-card" role="dialog" data-preview-level="event" data-preview-state="closed">
    <div class="preview-inner">
      <div class="preview-header">
        <span class="preview-tag-badge">核心</span>
        <span class="preview-status-badge pending">进行中</span>
      </div>
      <h4 class="preview-title">跨日冲刺评审会</h4>
      <div class="preview-time-bar">🕒 14:00 - 16:00</div>
      <p class="preview-excerpt">评审 Q3 架构演进方案及各模块交付...</p>
      <div class="preview-actions">
        <button class="preview-btn" data-action="toggle">标记完成</button>
        <button class="preview-btn danger" data-action="delete">删除</button>
      </div>
    </div>
  </div>
</div>
```

---

### 4.3 月份聚合单元与月预览 DOM (`.blocko-month-cluster`)

在年视图中，12 个月份以聚合单元形式呈现。点击某月时触发月度日程列表预览：

```html
<div 
  class="blocko-month-cluster"
  data-month-id="2026-09"
  data-month-preview-active="false"
  style="--month-completion-rate: 75%;"
>
  <div class="cluster-header">
    <span class="cluster-title">9月</span>
    <span class="cluster-badge">12 项</span>
  </div>

  <div class="cluster-mini-matrix">
    <!-- 简易月份点阵网格 -->
  </div>

  <!-- 【月级日程列表预览插槽】：展示该月统计指标与月度重点日程列表 -->
  <div class="part-month-preview" role="dialog" data-preview-level="month">
    <div class="part-month-header">
      <span class="part-month-title">2026年9月</span>
    </div>
    <div class="part-month-stats">
      <span class="part-stat-total">总日程: 12 项</span>
      <span class="part-stat-completed">已完成: 9 项 (75%)</span>
    </div>
    <div class="part-month-agenda-list">
      <div class="part-month-agenda-item" data-slice-id="evt-1">
        <span class="part-title">24日日程1</span>
        <time class="part-time">09:00 - 10:00</time>
      </div>
    </div>
  </div>
</div>
```

---

### 4.4 顶层全局传送宿主 (`.blocko-global-preview-host`)

当切片或槽位配置 `teleport: true` 时，预览节点将被镜像传送至顶层宿主 `<div class="blocko-global-preview-host">` 中渲染，避免被父级 `transform` 或 `overflow: hidden` 裁剪。宿主同时驱动四阶段预览状态机 `PreviewStateMachine`（`closed` → `opening` → `active` → `closing` → `closed`）：
```html
<div 
  class="blocko-global-preview-host"
  data-preview-level="day"
  data-preview-active="true"
  data-preview-state="active"
  data-anchor-mode="drawer_side"
>
  <!-- 传送过来的 .part-slot-preview / .part-preview-card / .part-month-preview -->
</div>
```

---

## 5. 皮肤清单规范 (`manifest.json`)

在 `views[view_name].preview` 中，皮肤可以分别针对**日程详情预览（`event_preview`）**、**日与日程列表预览（`day_preview`）**和**月度日程列表预览（`month_preview`）**进行声明式编排：

```json
{
  "$schema": "https://blocko.app/schemas/skin-manifest-v4.7.json",
  "id": "cyber-ring",
  "bundle_id": "com.blocko.skin.cyber-ring",
  "name": "赛博星轨罗盘",
  "version": "4.7.0",
  "author": "Blocko Design Lab",
  "minAppVersion": "1.0.0",
  "description": "极坐标时空环形排布与霓虹流光主题，支持三级全动态动画预览",
  "meta": {
    "name": "赛博星轨罗盘",
    "author": "Blocko Design Lab",
    "description": "极坐标时空环形排布与霓虹流光主题，支持三级全动态动画预览",
    "preview": "preview.svg"
  },
  "tokens": {
    "--bg": "#090d16",
    "--primary": "#06b6d4"
  },
  "css_override": "",
  "navigation": {
    "default_view": "month",
    "supported_views": ["day", "week", "month", "year"],
    "switcher_ui": "system_minimal",
    "jumps": {
      "year_to_month": { "source": "year", "target": "month", "trigger": "dblclick" },
      "month_to_day": { "source": "month", "target": "day", "trigger": "dblclick" }
    }
  },
  "views": {
    "month": {
      "topology": { "type": "linear_grid" },
      "navigation_jump": {
        "trigger": "dblclick",
        "target_view": "day",
        "enabled": true
      },
      "preview": {
        "layout_archetype": "linear_flow",
        "event_preview": {
          "trigger": "click",
          "anchor_mode": "slice_relative",
          "teleport": true,
          "toggle_on_reclick": true,
          "offset": [12, 0],
          "animation": "cyber-glow-zoom"
        },
        "day_preview": {
          "trigger": "click",
          "anchor_mode": "drawer_side",
          "teleport": true,
          "toggle_on_reclick": true,
          "animation": "slide-in-right"
        }
      }
    },
    "year": {
      "topology": { "type": "linear_grid" },
      "navigation_jump": {
        "trigger": "dblclick",
        "target_view": "month",
        "enabled": true
      },
      "preview": {
        "month_preview": {
          "trigger": "click",
          "anchor_mode": "viewport_modal",
          "teleport": true,
          "toggle_on_reclick": true,
          "animation": "spring-scale-up"
        }
      }
    }
  }
}
```

### 5.1 预览与跳转核心字段解析

| 字段 | 可选值 | 说明 |
| :--- | :--- | :--- |
| `topology.type` | `"linear_grid"` \| `"radial_ring"` \| `"free_board"` | **宿主画布提前硬编码的拓扑驱动模式（皮肤唯一允许使用的硬编码契约）**：<br>• `linear_grid`: 标准笛卡尔线性网格<br>• `radial_ring`: 极坐标环形罗盘<br>• `free_board`: 自由二维画板平面 |
| `navigation_jump` | `{ trigger, target_view, enabled }` | **视图层级交互跳转声明**：<br>• `trigger`: `"dblclick"` \| `"click"`<br>• `target_view`: `"day"` \| `"week"` \| `"month"` \| `"year"`<br>允许皮肤声明双击该视图元素时跳转到的下一级视图（如年视图双击跳转月视图、月视图双击跳转日视图），杜绝宿主业务层硬编码 |
| `trigger` | `"click"` \| `"hover_and_focus"` \| `"always_visible"` | 触发时机：点击触发 / 悬浮聚焦触发 / 始终保持可见 |
| `toggle_on_reclick` | `true` \| `false` | **重击收回交互**：当用户再次点击同一个已激活展开预览的元素时，是否自动收回/关闭预览窗格（与双击跳转视图优雅区分） |
| `anchor_mode` | `"slice_relative"` \| `"slot_center"` \| `"in_situ"` \| `"drawer_bottom"` \| `"drawer_side"` \| `"viewport_dock"` \| `"viewport_modal"` | **显示形态与锚点策略**：<br>• `slice_relative`: 相对点击切片浮动<br>• `slot_center`: 槽位正中弹跳<br>• `in_situ`: 原地卡片手风琴折叠展开<br>• `drawer_bottom`: 视口底部滑出抽屉<br>• `drawer_side`: 视口右侧/左侧滑出抽屉<br>• `viewport_dock`: 停靠在侧边栏面板<br>• `viewport_modal`: 视口全屏居中模态卡片 |
| `teleport` | `true` \| `false` | 是否传送至顶层容器 `<div class="blocko-global-preview-host">`，防止层级溢出被裁剪 |
| `animation` | 标识符 (如 `"cyber-glow-zoom"`, `"parchment-slide"`) | 皮肤声明的弹出动画类型，对应 CSS `@keyframes` |
| `shapes` | 路径 (如 `"assets/shapes.svg"`) | 矢量剪裁库，用于异形气泡或撕纸边缘裁剪 (`clip-path`) |

---

## 6. 皮肤样式与预览渲染实战 (`skin.tokens.css`)

**协议核心铁律**：内核与宿主只负责在点击或交互时切换 `data-*-active="true"` 属性和挂载对应的语义零件，**所有预览怎么显示、排版结构、视觉样式、弹出动画 100% 由具体皮肤包的 CSS 决定！**

---

### 6.1 实战一：点击具体日程 —— 日程详情预览（赛博光晕卡片）

```css
/* 1. 默认隐藏日程详情卡片 */
.blocko-slice .part-preview-card {
  display: none;
  opacity: 0;
  pointer-events: none;
}

/* 2. 点击或程序激活态：弹出光晕卡片并执行弹性动画 */
.blocko-slice[data-preview-active="true"] .part-preview-card,
.blocko-global-preview-host[data-preview-level="event"] .part-preview-card {
  display: block;
  opacity: 1;
  pointer-events: auto;
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  width: 280px;
  background: rgba(15, 23, 42, 0.95);
  backdrop-filter: blur(12px);
  border: 1px solid var(--accent-neon, #00ffcc);
  border-radius: 12px;
  padding: 16px;
  box-shadow: 0 0 20px rgba(0, 255, 204, 0.35);
  z-index: 1000;

  /* 皮肤专属定义的弹出动画 */
  animation: cyber-glow-zoom 0.24s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}

@keyframes cyber-glow-zoom {
  0% {
    transform: scale(0.85) translateY(-8px);
    opacity: 0;
  }
  100% {
    transform: scale(1) translateY(0);
    opacity: 1;
  }
}
```

---

### 6.2 实战二：月视图中点击某日 —— 日历详情与日程列表预览（右侧抽屉式手账便签）

```css
/* 1. 默认日预览隐藏 */
.blocko-slot .part-slot-preview,
.blocko-global-preview-host[data-preview-level="day"] .part-slot-preview {
  display: none;
}

/* 2. 皮肤决定以【右侧滑出抽屉】形式展示日详情与日程列表 */
.blocko-global-preview-host[data-preview-level="day"][data-preview-active="true"]:not([data-preview-state="closing"]) .part-slot-preview {
  display: flex;
  flex-direction: column;
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  width: 360px;
  background: #fdfbf7; /* 手账宣纸淡黄 */
  border-left: 2px solid #e0d8c3;
  padding: 24px;
  box-shadow: -8px 0 32px rgba(0, 0, 0, 0.12);
  z-index: 2000;

  /* 皮肤专属滑入动效 */
  animation: parchment-drawer-slide 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.blocko-global-preview-host[data-preview-level="day"][data-preview-state="closing"] .part-slot-preview {
  display: flex;
  flex-direction: column;
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  width: 360px;
  animation: parchment-drawer-retract 0.22s cubic-bezier(0.4, 0, 1, 1) forwards;
}

@keyframes parchment-drawer-slide {
  from { transform: translateX(100%); }
  to { transform: translateX(0); }
}

@keyframes parchment-drawer-retract {
  from { transform: translateX(0); }
  to { transform: translateX(100%); }
}

/* 3. 皮肤重排中国传统历法零件（所有选择器必须限定在 .blocko-* / :root / [data-skin*] 作用域内） */
.blocko-global-preview-host .part-slot-preview .part-day-header {
  font-family: "PingFang SC", "Noto Sans SC", sans-serif;
  font-size: 22px;
  font-weight: 700;
  color: #2b2523;
  border-bottom: 2px solid #dcd3be;
  padding-bottom: 8px;
}

.blocko-global-preview-host .part-slot-preview .part-day-lunar-group {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 16px 0;
  padding: 12px;
  background: #f4eee1;
  border-radius: 8px;
  font-size: 13px;
  color: #63534b;
}

/* 4. 皮肤渲染当日日程待办列表 */
.blocko-global-preview-host .part-slot-preview .part-day-agenda-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
  flex: 1;
}

.blocko-global-preview-host .part-slot-preview .part-agenda-item {
  background: #ffffff;
  border: 1px solid #e5ded2;
  border-radius: 8px;
  padding: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.blocko-global-preview-host .part-slot-preview .part-agenda-item:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
}
```

---

### 6.3 实战三：年视图中点击某月 —— 月度日程列表预览（极光毛玻璃中心模态卡片）

```css
/* 1. 默认隐藏月度预览 */
.blocko-month-cluster .part-month-preview,
.blocko-global-preview-host[data-preview-level="month"] .part-month-preview {
  display: none;
}

/* 2. 皮肤决定以【全屏中心弹性模态窗】呈现 */
.blocko-global-preview-host[data-preview-level="month"][data-preview-active="true"] {
  display: flex;
  align-items: center;
  justify-content: center;
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(8px);
  z-index: 3000;
}

.blocko-global-preview-host[data-preview-level="month"][data-preview-active="true"] .part-month-preview {
  display: flex;
  flex-direction: column;
  width: 520px;
  max-height: 80vh;
  background: linear-gradient(135deg, rgba(26, 32, 53, 0.95), rgba(16, 20, 36, 0.98));
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 20px;
  padding: 28px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5), 0 0 40px rgba(99, 102, 241, 0.25);

  /* 皮肤专属弹簧弹出动画 */
  animation: aurora-modal-spring 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}

@keyframes aurora-modal-spring {
  0% {
    transform: scale(0.7) translateY(20px);
    opacity: 0;
  }
  100% {
    transform: scale(1) translateY(0);
    opacity: 1;
  }
}

/* 3. 月度统计进度与日程清单 */
.blocko-global-preview-host .part-month-preview .part-month-header {
  font-size: 20px;
  font-weight: 700;
  color: #ffffff;
}

.blocko-global-preview-host .part-month-preview .part-month-stats {
  display: flex;
  justify-content: space-between;
  margin: 14px 0 20px 0;
  padding: 10px 16px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.05);
  color: #94a3b8;
  font-size: 13px;
}

.blocko-global-preview-host .part-month-preview .part-month-agenda-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
}

.blocko-global-preview-host .part-month-preview .part-month-agenda-item {
  padding: 10px 14px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  justify-content: space-between;
  color: #e2e8f0;
}
```

---

## 7. 质量验收与性能标准 (Verification)

1. **三级预览交互与帧率要求**：
   - 包含 30 个 Slot、每个 Slot 20 条切片时，首帧合成渲染耗时 $\le 16\text{ms}$。
   - 无论是日程级、日级还是月级预览弹出，CSS 动画均需保持 60fps / 120fps 稳定动效，严禁触发布局重排抖动（Layout Thrashing）。
2. **状态隔离与 0 动态 JS 执行**：
   - 任何官方 DLC 皮肤包均不得包含可执行 JS 文件，所有预览的排版重构、浮窗定位与弹出动效必须 100% 依托 CSS 规范实现。
3. **GPU 负载与省电**：
   - 预览展开后，Tab 键焦点流顺畅传导至卡片与操作按键上，符合 WAI-ARIA 规范；离开视口时自动冻结底层矢量动效，空闲状态 GPU 占用率 $\le 3\%$。

---

## 8. 安全沙箱与校验契约 (Security Sandbox & Verification Rules)

所有官方及第三方皮肤包在进入运行态前，必须通过 `@blocko/core` 中 `SkinSecurityScanner` 与 `SkinSignatureVerifier` 的全链路安全校验：

1. **路径与扩展名白名单**：
   - 严格拦截 Zip-Slip（`../`、绝对路径、URL 编码 `%2e`、`C:` 盘符、NTFS ADS `:`、控制字符/空字节）及 Windows 保留设备名（含尾部空格/点号绕过）。
   - 仅允许白名单静态扩展名：`.json`、`.css`、`.svg`、`.png`、`.jpg`、`.jpeg`、`.webp`、`.gif`、`.woff2`、`.lottie`、`.riv`。
2. **CSS 安全扫描与作用域隔离**：
   - 扫描前剥离注释并解码 CSS 转义序列，严禁 `</style>` / `<script>` 逃逸、`@import`、`@font-face`、`@namespace`、`expression()`、`behavior:`、`-moz-binding:`、`image-set()` 及外部/脚本 `url()`（仅允许包内相对静态资产或本地 `#id` 片段）。
   - 所有样式规则必须限定在 `:root`、`.blocko-*` 或 `[data-skin*]` 作用域内（`@keyframes`/`@media`/`@supports` 除外），严禁全局选择器泄漏。
   - `tokens` 键名必须匹配 `--[a-zA-Z0-9_-]+`，值禁止包含 `;`、`{`、`}`、`<`、`>`、`url(`、`expression(` 等注入字符。
3. **SVG XSS 防护**：
   - 严禁 `<script>`、`<!DOCTYPE>` / `<!ENTITY>`、`on*` 内联事件属性、`<foreignObject>`、SMIL 动画标签（`<animate>`、`<set>` 等）以及非 `#local-id` 的外部或脚本 `href` / `xlink:href`。
4. **原型链防污染与全量数字签名**：
   - `manifest.json` 必须通过 `safeJsonParse` 拦截 `__proto__`、`constructor`、`prototype`，且 `id` / `bundle_id` / `version` / `views.*.topology.type` 严格受 schema 约束。
   - `SkinSignatureVerifier` 对完整规范化清单（含 `id`、`bundle_id`、`meta`、`navigation`、`views`、`tokens`、`css_override` 及可选文件哈希）执行 ECDSA P-256 + SHA-256 验签。