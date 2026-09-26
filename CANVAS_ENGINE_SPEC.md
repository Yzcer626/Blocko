# 时块 (Blocko) 画布引擎与皮肤协议承载规范 (v2.0)
> **Canvas Engine & Skin Protocol Mounting Specification**  
> 对应协议基准：[`SKIN_PROTOCOL_SPEC.md`](file:///d:/Temp/calendar/SKIN_PROTOCOL_SPEC.md) (v4.6)  
> 适用工程：`@blocko/core`, `@blocko/ui` (或 `@blocko/web` / `@blocko/desktop`)

---

## 1. 架构目标与职责边界

Blocko 画布（Canvas Engine）并非普通的静态日历网格，而是**承载皮肤协议的动态拓扑运行时宿主（Topology & Slot Runtime Host）**。

### 1.1 核心边界分工
- **Headless Core (`@blocko/core`)**：负责实体管理（`TemporalEntity`）、时间归一化计算、时区/农历转换、并发分轨冲突检测与生成 `SlotContext` / `EventSlice`。
- **Skin Protocol (`SKIN_PROTOCOL_SPEC.md`)**：提供声明式清单（`manifest.json`）、静态资产（SVG/9-Slice/切片）与纯 CSS 变量规则（`skin.tokens.css`），**0 动态 JS 执行**。
- **Canvas Engine（本文档规范）**：
  1. 接收皮肤 `manifest.json` 并动态编排**空间拓扑骨架（Topology Viewport）**。
  2. 实现**双模工作区（Flow Grid 流式网格 / Free Canvas 自由画布）**与**极坐标/异形视口**的映射。
  3. 挂载与管理 `SlotContext` 虚拟化流，把切片精准投影到宿主 DOM 节点。
  4. 托管声明式矢量动效运行时（Lottie / DotLottie / Rive）生命周期。
  5. 拦截并向内核转发所有交互突变动作（`Dispatcher`）。

```
┌───────────────────────────────────────────────────────────────────────────────┐
│                                 皮肤包资源层                                  │
│   manifest.json  │  skin.tokens.css  │  assets/  │  animations/*.riv|lottie  │
└──────────────────────────────────────┬────────────────────────────────────────┘
                                       │ 装载 / 挂载
                                       ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│                       画布引擎拓扑宿主 (Blocko Canvas Host)                    │
│  ┌───────────────────────┐  ┌───────────────────────┐  ┌───────────────────┐  │
│  │   双模视口排版系统    │  │  动态槽位与切片投影池 │  │  矢量动效调度总线 │  │
│  │ (Linear / Radial Ring)│  │ (Virtual DOM / Mount) │  │(IntersectionPause)│  │
│  └───────────┬───────────┘  └───────────┬───────────┘  └─────────┬─────────┘  │
└──────────────┼──────────────────────────┼────────────────────────┼────────────┘
               │ 0.0 ~ 1.0 几何注入        │ DOM 渲染 & data-* 绑定 │ 突变分发
               ▼                          ▼                        ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│                            时块无界面内核 (@blocko/core)                       │
│  - TemporalEntity 统一池与 RRULE 推演                                          │
│  - 归一化局部切片生成器 (EventSlice Generator)                                  │
│  - 统一突变分发器 (Dispatcher)                                                 │
└───────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. 皮肤清单与拓扑视口映射 (Topology Mapping)

画布必须解析皮肤 `manifest.json` 中的 `views` 配置，并在切换视图时动态装配对应的布局驱动器。

### 2.1 拓扑驱动器分类 (Topology Drivers)

画布视口在宿主端提前硬编码并原生仅提供以下三种拓扑驱动器（**此 3 种模式为系统严格白名单，亦为皮肤包唯一允许依赖使用的引擎硬编码契约**）：

| 拓扑类型 (`topology.type`) | 空间排列几何 | 坐标映射逻辑 | 典型应用场景 |
| :--- | :--- | :--- | :--- |
| `linear_grid` (默认) | 笛卡尔坐标 / CSS Grid | 标准横纵向流动，支持 48/96 分刻度或等比列排布 | 常规日/周/月视图、甘特图 |
| `radial_ring` | 极坐标系 $(\theta, r)$ | 中心点 `center_offset` + 基础半径 `radius_px`，槽位依角度 $\theta = \frac{360^\circ}{N} \cdot i$ 旋转排列。分轨通常由皮肤样式将 `--lane-index` 映射为半径差或旋转偏移 | 赛博罗盘、星轨钟表、环形日程环 |
| `free_board` | 自由二维平面 | 独立绝对坐标 $(x, y, w, h, z)$，启用磁力吸附（Magnetic Snap）与惯性平移平铺 | 手账手作台、便签自由拼贴、无限白板 |

> **协议硬编码约束原则**：
> 画布引擎绝不执行皮肤包传入的任何自定义布局代码。皮肤包在 `manifest.json` 中声明视图时，`views[view_id].topology.type` 必须枚举于以上三种硬编码类型之一。除选择此三种拓扑模式之一外，所有布局微调、零件呈现、弹窗动画与视觉主题均由皮肤的纯 CSS 与静态资产实现。

### 2.2 拓扑内置硬编码操作集 (Hardcoded Topology Operations)

画布视口引擎为每类拓扑驱动器提供一组**原生硬编码的标准交互操作库**。对于最常用的 `linear_grid`（线性网格/时间轴视图），画布引擎在宿主端内置封装了以下标准原子操作：

| 拓扑内置操作 | 操作标识 | 触发与流转行为 | 皮肤声明与调用方式 |
| :--- | :--- | :--- | :--- |
| **弹出预览** | `linear_grid.open_preview` | 激活穿透浮层宿主，设置 `data-preview-state="opening"`，加载目标槽位/切片语义零件，触发进场动画并流转至 `data-preview-state="active"` | 皮肤在 `manifest.json` 的 `preview.interactive_preview` 中配置 `trigger: "click"` 与 `placement` |
| **收回预览** | `linear_grid.retract_preview` | **绝不瞬间销毁 DOM**；先将宿主标记为 `data-preview-state="closing"`，保持 DOM 挂载以完整执行皮肤定义的退场动画与平滑宽度收缩，待动画结束（`animationend` / 240ms）后解挂 DOM 并重置为 `closed` | 皮肤在 `manifest.json` 中配置 `toggle_on_reclick: true`，或用户点击卡片右上角收回按钮 |
| **切换预览** | `linear_grid.toggle_preview` | 封装单双击防冲突与防抖状态机：初次点击 0ms 秒开；对已激活元素再次点击时启动 220ms 延时收回定时器；若侦测到快速双击则自动拦截取消收回 | 皮肤在视图配置中声明 `toggle_on_reclick: true`，画布引擎自动接管该槽位的防抖与流转 |
| **层级跳转** | `linear_grid.jump_view` | 执行下钻视图切换（如年视图双击跳转月视图、月视图双击跳转日视图），并协调清理当前视图的预览抽屉 | 皮肤在 `navigation_jump` 中声明 `target_view` 与 `trigger` |
| **行数自适应与卡片顺延** | `linear_grid.dynamic_month_rows` | **行高恒定不减小**：若整行为非本月日期则彻底丢弃不显（动态为 5 行）。当需显示 6 行时（如 11 月），保持基准行高（48px），驱动网格容器自适应伸展，下方卡片（日程/农历）自动下滑顺延，第 6 行平滑浮现 | 引擎自动根据日期矩阵动态计算 `--month-rows` 并协调视口高度拉伸，皮肤通过 CSS 变量定制基准行高 |
| **全页无级折叠与还原** | `linear_grid.continuous_collapse` | 从整个视口捕获垂直滑动手势，驱动网格在全月展开态与选中行单周折叠态之间做**连续可逆的动态高度压缩与还原**，预留选中边框与高亮阴影净空 | 引擎实时计算 `collapseProgress` 并驱动几何变换，皮肤无需任何 JS |
| **横向多月手势滑动同步** | `linear_grid.horizontal_swipe_sync` | 左右滑动手势切换时，实时同步左右相邻月份视图位移；当滑向不同行数月份时，视口高度随滑动手势比例实时做线性高度插值过渡 | 引擎三槽滑动视口（Track）硬编码驱动 |
| **单元格文字与省略号排版** | `linear_grid.cell_typography` | 公历大数字与农历小字号严格分层；超长节日名称硬编码格式化为首 3 字加专属底基线三点下省略号 `<span class="m-dots">...</span>`（杜绝 CJK 居中省略号 `···`）；休/班角标默认硬编码透明背景仅保留极简纯色文字 | 引擎硬编码保证排版一致性，皮肤仅需通过 CSS 变量定义颜色 |

> **能力与风格的解耦契约**：
> 画布引擎硬编码负责事件捕获、时序防抖、状态机流转（`closed` -> `opening` -> `active` -> `closing` -> `closed`）、5/6 行动态自适应伸展、手势平滑折叠及 DOM 挂载生命周期；
> **上述所有操作与动力学规范严格仅硬编码于 `linear_grid` 拓扑驱动器内部，严禁扩散至 `radial_ring` 或 `free_board`**；
> 皮肤包则无需（亦禁止）包含任何 JS 交互逻辑，仅需通过 `manifest.json` 声明调用哪项操作，并通过纯 CSS `@keyframes` 提供独有的进场与退场动画（如 `slide-in` 与 `slide-out`），实现零代码与极佳美学的统一。

### 2.3 视口根容器规范

画布根容器必须作为 CSS 变量注入的顶层锚点，并承载视口平移缩放变换与穿透浮层宿主：

```html
<div 
  class="blocko-canvas-viewport"
  data-skin-id="com.blocko.skin.cyber-ring"
  data-view-id="week_ring"
  data-topology-type="radial_ring"
  data-pannable="true"
  style="
    --canvas-zoom: 1.0;
    --canvas-pan-x: 0px;
    --canvas-pan-y: 0px;
  "
>
  <!-- 动态世界坐标层 (World Layer) -->
  <div class="blocko-canvas-world">
    <!-- 槽位节点集群嵌入于此 -->
  </div>

  <!-- 全局预览与穿透浮层宿主 (Teleport Host，不受槽位 overflow 与 3D transform 限制) -->
  <div class="blocko-global-preview-host" aria-live="polite"></div>
</div>
```

### 2.4 视角拖拽与边界物理约束运行时 (Viewport Pan & Bounds Runtime)

画布运行时必须解析皮肤清单声明的 `viewport` 约束，驱动视口漫游与交互手势：

1. **拖拽允许判定 (`pannable`)**：
   - 若 `pannable: false`，画布禁用视口漫游 Pointer 手势，仅响应内部卡片或切片的局部点击交互。
   - 若 `pannable: true`，画布在空白背景区域捕获 `pointerdown`，进入平移漫游模式。
2. **移动边界 clamp 与阻尼算法 (`pan_bounds`)**：
   - 当 `pan_bounds === "unlimited"` 时，允许无边界漫游。
   - 当配置指定坐标区间时，画布在每帧计算目标位移 $(P_x, P_y)$：
     $$X_{\text{clamped}} = \begin{cases} 
     \min_x - (\min_x - P_x) \cdot \text{damping} & P_x < \min_x \\
     P_x & \min_x \le P_x \le \max_x \\
     \max_x + (P_x - \max_x) \cdot \text{damping} & P_x > \max_x
     \end{cases}$$
   - 用户松手（`pointerup`）时，若超出边界，通过 CSS Spring / requestAnimationFrame 执行顺滑的弹簧回弹动画（Restitution），重置至有效边界内。
3. **硬件加速保证**：
   - 视口偏移量必须直接写入 `--canvas-pan-x` 与 `--canvas-pan-y`，并应用在 `.blocko-canvas-world` 的 `transform: translate3d(var(--canvas-pan-x), var(--canvas-pan-y), 0) scale(var(--canvas-zoom))` 上，避免引起全局 Reflow。

---

## 3. 槽位与切片宿主渲染标准 (Slot & Slice Host Pipeline)

### 3.1 槽位容器（Slot Container）创建准则
画布在接收内核发出的 `SlotContext[]` 序列时，按皮肤拓扑规则在世界坐标层渲染 `blocko-slot` 节点：

1. **必须注入的属性 (`data-*`)**：
   - `data-slot-id`: 槽位全局唯一标识符（如 `"2026-10-02"`）。
   - `data-is-today`: 当槽位处于当前客户端日期时为 `"true"`，否则 `"false"`。
   - `data-has-urgent`: 若该槽位内存在 `priority >= 3` 或标记紧急的待办，必须设为 `"true"`。
   - `data-tense`: 当日所处时态 (`"past" | "now" | "future"`)。
2. **必须注入的 CSS 自定义属性**：
   - `--slot-count-load`: 事项总数对负载的归一化比率 ($0.0 \sim 1.0$)。
   - `--slot-time-load`: 当天被日程占用的有效时长比率 ($0.0 \sim 1.0$)。
   - `--slot-total-count`: 槽位内事件与待办总计数量。
   - `--slot-pending-count`: 槽位内处于未完成状态的待办数量。

### 3.2 切片节点（Slice Node）挂载与零件化准则
槽位内部的 `.blocko-slice-container` 负责承接切片：

1. **结构规范（对齐原子语义零件 `Semantic Primitives`）**：
   - 每个切片根节点带有类名 `.blocko-slice`。
   - 内部由扁平原子语义零件构成：
     - `.part-progress`（跨日阶段指示）
     - `.part-time`（时间段显示与元数据）
     - `.part-title` 与 `.part-excerpt`（标题与摘要文本）
     - `.part-priority`（优先级指示器）与 `.part-tags`（分类标签）
     - `.part-action-toggle`（快捷完成/取消操作开关）
     - `.part-preview-card`（原位或穿透悬浮预览卡片插槽）
2. **切片数据属性 (`data-*`)**：
   - `data-slice-id`: 切片 ID。
   - `data-type`: `"event"`（带时长的事件）或 `"task"`（待办事项）。
   - `data-phase`: 跨日切片拓扑阶段（`"single" | "start" | "middle" | "end"`）。
   - `data-is-main`: `"true" | "false"`（首日为主切片，中间与结尾切片标题默认柔化或隐藏）。
   - `data-tense`: `"past" | "now" | "future"`。
   - `data-status`: `"pending" | "completed" | "cancelled"`。
   - `data-priority`: `"0" | "1" | "2" | "3"`。
   - `data-preview-active`: `"true" | "false"`（当前切片预览卡片是否处于激活激活态）。
   - `data-anchor-placement`: 预览卡片自适应避让方位（如 `"bottom-right" | "top-left"`）。
3. **切片 CSS 变量注入**：
   - `--start-ratio`: 开始时间占当天的比率 ($0.0 \sim 1.0$)。
   - `--duration-ratio`: 时长占当天的比率 ($0.0 \sim 1.0$)。
   - `--lane-index`: 冲突避让并排轨号（$0, 1, 2\dots$）。
   - `--lane-total`: 槽位此时刻最大并发总轨数。
   - `--entity-color`: 实体主题色 Token 或 Hex/HSL 色值。
   - `--anchor-x`, `--anchor-y`: 切片相对于视口或槽位参考系的绝对像素锚点坐标。
   - `--anchor-width`, `--anchor-height`: 切片当前的渲染宽高尺寸。

### 3.3 三级多态交互预览与顶层穿透挂载 (Tiered Preview & Teleport Host Pipeline)

画布引擎作为承载协议的运行时，遵循《SKIN_PROTOCOL_SPEC.md v4.7》管理三级预览状态的分发与挂载，**所有预览的显示形态、排版结构与弹出动画 100% 交由具体皮肤包确定**：

1. **日程级详情预览（Event Detail Preview）**：
   - 触发条件：点击或聚焦 `.blocko-slice` 切片。
   - 行为：切换切片属性 `data-preview-active="true"`。若声明 `teleport: true`，将 `.part-preview-card` 镜像至 `.blocko-global-preview-host`，并标记 `data-preview-level="event"`。
2. **日级与日程列表预览（Day & Day-Agenda Preview in Month View）**：
   - 触发条件：在月视图中点击 `.blocko-slot` 槽位。
   - 行为：切换槽位属性 `data-slot-preview-active="true"`。宿主通过 `renderDayPreviewDOM` 组装包含公历、农历节气（`.part-day-lunar-group`）与该日日程列表（`.part-day-agenda-list`）的标准语义零件。若配置穿透，镜像至顶层宿主并标记 `data-preview-level="day"`。
3. **月度日程列表预览（Month Agenda Preview in Year View）**：
   - 触发条件：在年视图中点击 `.blocko-month-cluster` 月份单元。
   - 行为：切换月份属性 `data-month-preview-active="true"`。宿主通过 `renderMonthPreviewDOM` 组装包含月度指标（`.part-month-stats`）与重点日程清单（`.part-month-agenda-list`）的语义零件。若配置穿透，镜像至顶层宿主并标记 `data-preview-level="month"`。
4. **视觉与动效完全由皮肤掌控**：
   - 画布引擎不干预弹出形式（抽屉、气泡、模态弹窗、原位展开），皮肤通过 `manifest.json` 声明定位模式，通过 `skin.tokens.css` 编写纯 CSS `@keyframes` 动画与样式，实现 0 JS 注入的安全动态呈现。

### 3.3.1 双向对称流畅动效生命周期 (Bidirectional Smooth Animation Lifecycle: Open & Retract)

为保证极致丝滑的交互体验，**预览抽屉的收回与弹出必须具备同等严格的满帧（60FPS/120FPS）流畅度，严禁在收回时瞬间卸载 DOM 导致视觉卡顿或白屏突变**：

1. **4 阶段状态机流转 (`PreviewStateMachine`)**：
   - `closed`：`data-preview-active="false"`, `data-preview-state="closed"`，容器隐藏且不占用布局空间。
   - `opening`：`data-preview-active="true"`, `data-preview-state="opening"`，主视口网格列宽平滑展开，触发皮肤定义的进场动画（如 `default-dock-slide-in`）。
   - `active`：`data-preview-active="true"`, `data-preview-state="active"`，进入交互稳定状态。
   - `closing`：`data-preview-active="true"`, `data-preview-state="closing"`：
     - **保留 DOM 节点**：严禁提前调用 `replaceChildren()` 或瞬间切换为 `display: none`；
     - **退场动画执行**：触发皮肤或引擎提供的 `@keyframes *-slide-out` / `*-retract` 动画；
     - **布局协同平滑收缩**：主容器的列宽与间隙在动画窗口期（200ms ~ 260ms）内与抽屉内容同步平滑收缩；
     - **解挂与回收**：待动画完成事件（`animationend` / 安全延时）触发后，状态机才切入 `closed`，此时完成 DOM 卸载与内存回收。
2. **多套皮肤进退场动效对称性契约**：
   所有官方内置皮肤与第三方合规皮肤均需同时提供进场与退场对称 `@keyframes` 动画（如明亮皮肤的 `default-dock-slide-in` 与 `default-dock-slide-out`，暗黑皮肤的 `cyber-dock-glow-slide` 与 `cyber-dock-glow-retract`），并通过 `[data-preview-state="closing"]` 精确匹配触发。

---

## 4. 声明式矢量动效运行时总线 (Vector Animation Runtime)

画布引擎负责解析 `manifest.json` 中的 `animations` 节点，为 DOM 注入动效挂载点并进行集中生命周期管控，**杜绝在皮肤中引入第三方运行脚本**。

### 4.1 运行时引擎装配器 (Engine Adapters)
画布内置 3 类安全受控渲染引擎适配器：
1. **Lottie 引擎 (`@lottie-web`)**：消费 JSON 格式矢量动画。
2. **DotLottie 引擎 (`@dotlottie/dotlottie-js` / WASM)**：消费压缩二进制 `.lottie` 资源包。
3. **Rive 引擎 (`@rive-app/canvas`)**：消费 `.riv` 二进制文件，支持状态机与外部 Input 变量双向同步。

### 4.2 动效生命周期与调度策略 (Performance & Lifecycle)

```
        进入视口 (Intersection > 0.05)
 [待机/冻结] ──────────────────────────► [激活运行态]
     ▲                                       │
     │ 移出视口 / 窗口最小化                 │
     └───────────────────────────────────────┘
```

1. **视口感知休眠（Viewport Culling）**：
   - 画布维护单个全局 `IntersectionObserver` 监控所有具有动效的 `.blocko-slot`。
   - 当槽位离开视口范围时，其内部所有 Lottie/Rive 实例立即调用 `.pause()`；重新可见时恢复 `.play()`。
2. **状态机变量自动绑定 (Rive Auto-Binding)**：
   - 当 `manifest.json` 中配置了 `inputs` 映射（如 `"loadRatio": "--slot-time-load"`），画布的 MutationObserver 监听到对应 CSS 变量或属性变更时，通过 Rive State Machine Input 接口执行 `setInputVal(val)`，实现 0 代码动态形变。
3. **单次触发动效（One-Shot Triggers）**：
   - 当用户在待办切片触发完成时，画布派发微动效事件 `on_toggle_complete`。
   - 挂载单次动画（如打勾碎纸屑喷射）并在 Canvas 容器播放，单次播放完毕后立即清理 DOM 或释放缓冲区。

---

## 5. 交互突变与 Dispatcher 桥接 (Interaction Bridge)

皮肤**没有 JS 代码逻辑**，用户的所有点击、拖拽、修改必须转换为标准化协议事件回传给画布，再由画布统一提交给内核的 `Dispatcher`。

### 5.1 事件代理模型 (Event Delegation)
画布视口在顶层挂载事件委托代理，统一识别目标节点上的 `data-*` 与零件类名契约：

| 触发手势/动作 | 判定 DOM 元素与属性 | 派发 Action 契约 | 内核处理响应 |
| :--- | :--- | :--- | :--- |
| **完成/取消勾选** | 点击带有 `.part-action-toggle`、`.blocko-task-checkbox` 或 `data-action="toggle"` | `{ type: "TOGGLE", id: slice.entity.id }` | 实体状态流转并回写存储 |
| **快捷顺延** | 点击快捷动作按钮或菜单项 `data-postpone-mins="15"` | `{ type: "POSTPONE", id: slice.entity.id, minutes: 15 }` | 重新计算结束时间并切片重排 |
| **拖拽平移** | 拖动 `.blocko-slice` 并释放至新槽位 | `{ type: "MOVE", id: slice.entity.id, target_slot_time: timestamp }` | 保持相对 offset 移动时间戳并重算分轨 |
| **快捷删除** | 点击或按 Delete 键 | `{ type: "DELETE", id: slice.entity.id }` | 触发 5 秒撤销浮条，进入软删除 |

---

## 6. 日常秒开与运行期毫秒级保障规范 (Daily Instant-Open & Sub-millisecond Runtime)

> **设计共识**：皮肤首次安装/解包允许花费几百毫秒进行静态资产固化；**一旦皮肤完成首次装载，日常打开必须在 $\le 50\text{ms}$ 内视觉直出（秒开），运行期一切点击、拖拽与勾选必须在 $16\text{ms}$ 内（60FPS/120FPS 满帧）完成渲染响应。**

### 6.1 日常冷启动“双缓冲快照直出”链路 (Snapshot-First Fast Boot)

为了彻底跳过日常启动时“等待 SQLite 数据库连接建立、历法重新推演、皮肤重新解析”的长链路，画布采用**脱机快照双缓冲技术**：

```
[用户打开程序/回车]
        │
        ├─► (1) 【前台主线程 < 30ms】: 
        │       同步读取本地 LocalStorage/内存快照 (已烘焙的 HTML + CSS 变量)
        │       直接灌入视口 -> 首屏完整呈现，无骨架白屏，布局偏移 CLS = 0
        │
        └─► (2) 【后台 Worker 静默唤醒】: 
                异步拉起 SQLite/Wasm 与 Core 计算引擎
                比对时钟 (Tense) 与日程变更 -> 只对有差异的 Slot 局部打补丁 (Diff & Patch)
```

1. **退出/闲置自动烘焙快照 (`bake_viewport_snapshot`)**：
   - 每次日程发生变更或视口稳定静止 2 秒后，画布将当前屏幕可见区域（包含当前激活皮肤的完整 DOM 结构与已计算 CSS 变量）序列化保存为轻量快照（$< 5\text{KB}$）。
   - 下次打开应用时，页面 `index.html` 内部内联微脚本在所有外部 JS 库加载前，直接将该 HTML 片段置入容器。**用户体感是“点击瞬间画面即已就绪”。**
2. **状态增量对齐 (Silent Reconciliation)**：
   - 当内核在后台完成 SQLite 数据校验后，比对当前现实时间。若跨天或有新增事项，仅精准派发受影响的 `SlotContext`，通过单节点更新完成无缝平滑过渡。

### 6.2 运行期毫秒级交互与满帧保障 (Sub-16ms Frame Budget)

在日常使用过程（缩放、漫游、待办勾选）中，所有操作严禁产生掉帧或卡顿：

1. **绝对 CSS 样式隔离 (`contain: strict`)**：
   - 所有槽位 `.blocko-slot` 强制应用 `contain: layout style paint;`。
   - 单个切片的点击、勾选、微动效只局限在自身槽位内部重绘，**不会引起整个画布或父级视口的全局 Reflow/Repaint**。
2. **GPU 硬件合成层隔离 (Zero-Reflow Dragging)**：
   - 视口漫游平移（Pan）与缩放（Zoom）完全由 GPU Compositor 承载：
     `transform: translate3d(var(--canvas-pan-x), var(--canvas-pan-y), 0) scale(var(--canvas-zoom))`
   - 严禁在拖拽的 `pointermove` 事件中读取或修改 `top/left/width/height/scrollTop` 等几何属性，确保手势跟手性延迟 $\le 8\text{ms}$。
3. **DOM 节点对象池回收（Slot/Slice Recycling Pool）**：
   - 在大月历/自由画布快速拖拽漫游时，移出视口的槽位不执行 `removeChild`，而是移入空闲对象池。
   - 新进入视野的日期直接复用已有 DOM 节点，仅更新属性与 CSS 变量，**从物理上消除频繁垃圾回收（GC 毛刺）引起的瞬时掉帧**。
4. **离屏动效挂起（Zero Offscreen Overhead）**：
   - 视口外的 Lottie/Rive 动效通过 `IntersectionObserver` 自动调用 `.pause()`，挂起后台 GPU/CPU 计算，杜绝空转耗电。

---

## 7. 质量验收与性能门禁 (Verification Targets)

| 场景 | 指标项 | 验收标准 | 验证手段 / 预期表现 |
| :--- | :--- | :--- | :--- |
| **日常二次冷启动** | 首屏有内容绘制 (FCP) | **$\le 30\text{ms}$** | 缓存快照瞬时呈现，肉眼零白屏 |
| **日常二次冷启动** | 首帧可交互时间 (TTI) | **$\le 60\text{ms}$** | 快照直接具备点击/勾选事件代理 |
| **高频拖拽漫游** | 渲染帧率 (Framerate) | **$\ge 58\text{ FPS}$** (推荐 120 FPS) | 包含 200 个复杂切片快速平移无掉帧 |
| **待办勾选/顺延** | 用户交互响应延迟 (INP) | **$\le 16\text{ms}$** (单帧内) | 乐观更新立即打勾，内核后台持久化 |
| **日常静置能耗** | 运行时空闲 CPU 占用 | **$\le 0.5\%$** | 离屏动效全部休眠，Compositor 零重绘 |
