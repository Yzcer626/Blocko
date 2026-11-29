# 时块 (Blocko) AI 功能体验评估与改进建议报告

> **评估基线**：[PRD v3.1](file:///d:/Dev/Project/AI/Blocko/%E4%BA%A7%E5%93%81%E9%9C%80%E6%B1%82%E6%96%87%E6%A1%A3%20(PRD)%EF%BC%9A%E8%BD%BB%E9%87%8F%E7%BA%A7%E9%AB%98%E8%87%AA%E7%94%B1%E5%BA%A6%E6%A8%A1%E5%9D%97%E5%8C%96%E6%97%A5%E5%8E%86%E5%BA%94%E7%94%A8%20(Blocko).md) · [多端技术架构总览](file:///d:/Dev/Project/AI/Blocko/%E6%9E%B6%E6%9E%84%E8%AE%BE%E8%AE%A1%E6%96%87%E6%A1%A3-%E6%80%BB%E8%A7%88.md) · [SKIN_PROTOCOL_SPEC.md](file:///d:/Dev/Project/AI/Blocko/SKIN_PROTOCOL_SPEC.md) · [CANVAS_ENGINE_SPEC.md](file:///d:/Dev/Project/AI/Blocko/CANVAS_ENGINE_SPEC.md)  
> **产品基因锚点**：极致轻量秒开（冷启动 $\le 120\text{ms}$、Web 离线包 $< 8\text{MB}$、桌面安装包 $< 15\text{MB}$）、双模自由排版画布、模块化时空切片、跨端本地优先（Local-First）与零后台耗电调度。  
> **文档状态**：首席产品评审官（curator）核验去重终稿 · BUG-01 ~ BUG-06 已修复（`4a2ba70`..`af31448`）

---

## 一、执行摘要与体验团队方法论

### 1.1 核心结论摘要
Blocko 具备同品类日历应用稀缺的**“Headless 内核计算 + 声明式沙盒皮肤拓扑 + 本地优先多端架构”**底座，但在真实高频使用中呈现出明显的**“重记录、轻智能；有骨架、缺闭环”**特征：
1. **底层计算原语超前于上层交互**：`packages/core` 已具备高精度农历/廿四节气/调休表、`SlotSummary` 负荷指标（`time_load`/`count_load`）、`SkinSecurityScanner` 与 `CanvasHistoryManager`，但 Web 端未接通撤销栈、缩放平移与负载视觉映射，甚至存在侧边栏“顺延 15 分 / 打卡切换”未绑定回调等断链。
2. **AI 切入不应做“套壳聊天机器人”，而应做“零占位基础设施”**：遵循 Blocko 轻量与高自由度基因，所有 AI 能力必须坚持 **“本地确定性规则优先（80% 场景 0 Token）→ 脱敏后的轻量结构化推理（20% 长尾）→ 幽灵预览与一键撤销（Ghost Preview + Undo）”** 三段式范式。
3. **跨视角去重收拢出 15 项高价值改进**：经交叉核验与冲突消解，将 4 位体验官共 20 条原始提案去重整合为 **P0 核心基建与高频闭环（6 项）、P1 差异化进阶体验（5 项）、P2 生态延展（4 项）**，并划定必须优先修补的 **6 项非 AI 工程阻塞缺陷**。

### 1.2 体验团队分工与验证方法论
本次评估由 4 位专项体验官在**零改动项目源码**的只读前提下并行执行，由首席产品评审官（curator）进行证据核验、路径校对与跨维度去重：

| 体验官角色 | 聚焦领域 | 实测与审计范围 |
| :--- | :--- | :--- |
| **重度日程规划与交互体验官** (`ux-scheduler`) | 排程效率、多视图时间轴、RRULE、农历与提醒调度 | Web 端 (`http://localhost:5173`) 创建/编辑/删除多类 `[Scheduler测试]` 日程（普通/3重冲突/全天/跨天/每日重复）+ `event-modal.ts`、`calendar-views/`、`rrule/expander.ts`、`lunar.ts` 源码审计 |
| **模块化画布与皮肤创意体验官** (`ux-canvas`) | 皮肤生态、双模画布拓扑、视觉密度与创作门槛 | Web 端逐一切换 5 套内置皮肤（`default-light`/`cyber-dark`/`morandi-nature`/`parchment-scrapbook`/`astrolabe-compass`）、拖拽卡片与导入校验 + `SKIN_PROTOCOL_SPEC`、`CANVAS_ENGINE_SPEC`、`packages/skins/`、`packages/ui/src/canvas/` 源码审计 |
| **跨端效率、桌面微件与隐私体验官** (`ux-multiplatform`) | 多端捕获、导入导出、离线同步与隐私安全架构 | Web 端账号/断网/离线商店/GDPR 物理擦除/导出实测 + `apps/desktop-windows`、`apps/mobile`、`apps/server`、`packages/pal`、`dataPrivacy.ts` 全端源码审计 |
| **个人复盘、目标管理与认知洞察体验官** (`ux-insights`) | 数据复盘、语义检索、目标拆解与负荷预警 | Web 端录入 7 条跨多天/多周 `[Insights测试]` 日程检验“周工作占比/下月空闲/历史检索”断层 + `models/{block,event}.ts`、`eventRepository.ts`、`year.ts` 源码审计 |

> **实测环境说明**：因 Swarm Worker 工具集未挂载 `browser` 子代理（`invoke_subagent` 不可用），4 位体验官均采用本地独立临时 Profile 驱动无头 Chromium / Microsoft Edge（Chrome DevTools Protocol，1440×900）对本地运行中的 `http://localhost:5173` 执行了真实 DOM 点击、表单提交、网络断连模拟与 IndexedDB/localStorage 状态探测（Web 主链路控制台 JS Error 为 `0`），并结合跨端源码完成了完整闭环校验。

---

## 二、Blocko 当前产品体验亮点与核心摩擦点全景

### 2.1 产品核心亮点（AI 改造必须保护的资产）
1. **中国本土历法与高精农历底层**：[lunar.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/calendar/lunar.ts) 内置 1900–2100 年高精度农历、干支生肖、廿四节气及支持热更新补丁的法定节假日/调休判定（`getLunarDateInfo` / `getHolidayStatus`），语义资产深厚。
2. **零动态代码的声明式多态拓扑**：[SKIN_PROTOCOL_SPEC.md](file:///d:/Dev/Project/AI/Blocko/SKIN_PROTOCOL_SPEC.md) 与 [scanner.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/skin/sandbox/scanner.ts) 将日历彻底拆解为 `linear_grid` / `radial_ring` / `free_board` 三种拓扑 + 原子语义零件（`part-*`），安全边界清晰，换肤即可重构视图形态且离线降级稳健（断网时皮肤商店自动提示并仅展示本地已下载皮肤）。
3. **跨端轻量化分层与移动端硬件调度**：`Headless Core + PAL + 多态适配器` 分层清晰，[MobileSlidingWindowScheduler](file:///d:/Dev/Project/AI/Blocko/apps/mobile/src/modules/services.ts) 与 `AlarmPlugin.java` 落地了 60+4 滑动窗口与厂商自启动引导，体现极客级离线履约能力。
4. **状态机自带 AI 沙盒基因**：[event.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/models/event.ts) 已定义 `TENTATIVE` 状态，且 PRD §2.2 明确约束仅 `CONFIRMED` 状态才向 OS 注册硬件提醒——天然适配“AI 先生成待定草稿，用户确认后再落盘唤醒通知”。

### 2.2 核心体验摩擦点与前置工程阻塞缺陷
在推进 AI 化之前，实测与源码审计暴露出以下结构性摩擦点与**必须前置修复的工程缺陷**：

#### （A）交互与认知层摩擦点
1. **重度录入与无检索断点**：全界面无搜索框、无筛选器、无日期直达入口；新建日程需点开 `#event-modal` 填写 7~9 个表单控件；不支持中文自然语言、农历/节气换算与冲突提示。
2. **“记录 → 洞察”完全断层**：年/周/月视图无任何时长统计、分类分布、计划 vs 实际偏差反馈；年视图 `12月` 因一条每日重复跑步习惯（`FREQ=DAILY`）导致 31 天全蓝高亮，无法分辨“真忙碌日”与“仅 1 小时习惯的空闲日”。
3. **视觉皮肤与画布可控性失衡**：
   - `parchment-scrapbook`（自由画布）拖拽卡片后无对齐/聚类/重置/撤销手段，卡片内容高度留白，浅灰农历文字在米白底色上对比度偏弱；
   - `astrolabe-compass`（星盘）圆环点仅展示极小圆点，无法一眼洞察忙闲与主题；
   - 皮肤商店底部原始 JSON 文本框报错晦涩（`[Security] 皮肤清单 manifest.json 格式非法...`），普通审美用户无从创作。
4. **跨端碎片捕获与迁移空白**：桌面端 `Win+Alt+C` 无法在失焦时唤醒且 `mini-widget` 窗口为空壳；移动端缺少系统分享（`ACTION_SEND`）与语音/拍照速记；全端均只有 `.ics`/JSON 导出，**无导入迁移入口**。

#### （B）实测发现的前置非 AI 工程阻塞缺陷（BUG-01 ~ BUG-06 已全部修复）
| 缺陷编号 | 状态 | 实测表现 | 源码根因定位 | 阻塞影响 |
| :--- | :--- | :--- | :--- | :--- |
| **BUG-01** | ✅ 已修复 (`4a2ba70`) | GDPR“物理擦除”假清理：点 `#btn-wipe-data` 后刷新页面，已删日程从 IndexedDB 重新复活 | `DataPrivacyManager` ([dataPrivacy.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/export/dataPrivacy.ts)) 仅清理 SQLite；Web/Mobile 擦除按钮清了 `localStorage` 却未清 `BlockoLocalDB` IndexedDB | 严重威胁 Local-First 与隐私合规信任底座 |
| **BUG-02** | ✅ 已修复 (`19acd21`) | 侧边栏「顺延 15 分」与日清单「完成勾选」点击无响应 | [preview.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-views/preview.ts) L295–301 漏传 `onToggleStatus`、L358–371 漏传 `onPostpone`（[previews.ts](file:///d:/Dev/Project/AI/Blocko/packages/ui/src/canvas/topology/previews.ts) 已实现对应 UI 与回调） | 阻塞 AI 一键顺延与状态追踪闭环 |
| **BUG-03** | ✅ 已修复 (`4a2ba70`, `19acd21`) | 年视图月份卡片显示“31 天有安排”，点开侧边栏却显示“0 项”；`canvas_blocks` 在 Web 端未落盘 | [preview.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-views/preview.ts) L311–316 直接过滤时间戳未调用 `expandOccurrences`；[indexeddb-storage.adapter.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/adapters/indexeddb-storage.adapter.ts) 未建 `canvas_blocks` store | 导致年视图复盘数据分裂、目标/习惯块无载体 |
| **BUG-04** | ✅ 已修复 (`d806805`) | 全天事件占满 24h 时间轴挤压冲突簇；跨天事件在周/日视图被截断为 30 分钟 | [shared.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-views/shared.ts) `buildTimelineItems` L87–95 硬编码全天 `0..1440` 且跨天 `endMin <= startMin` 回退为 `+30m` | 污染冲突检测与空闲时段可视化准确性 |
| **BUG-05** | ✅ 已修复 (`7722fda`) | 星盘（`astrolabe-compass`）周/日视图被垂直腰斩、年视图拉伸；手账皮肤残留 7 列星期表头；画布缩放/撤销失效 | [timeline-views.css](file:///d:/Dev/Project/AI/Blocko/apps/web/src/styles/timeline-views.css) 硬编码 `height: 1468px`、[radial.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-views/radial.ts) L379 误混入 `.year-month-card`、`template.ts` `.weekdays-bar` 未随拓扑隐藏；Web 端未接入 [CanvasTopologyHost](file:///d:/Dev/Project/AI/Blocko/packages/ui/src/canvas/topology/host.ts) 与 [CanvasHistoryManager](file:///d:/Dev/Project/AI/Blocko/packages/ui/src/canvas/historyManager.ts) | 阻塞 AI 画布聚类、幽灵预览与一键撤销 |
| **BUG-06** | ✅ 已修复 (`af31448`，Rust `cargo check` 待本机安装工具链复核) | 后端 `5xx` 时 `auth-state.ts` 误清本地登录态；Web `sw.js` 自毁导致真断网无法打开外壳；桌面端 Tauri 命令桩化 | [auth-state.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/auth-state.ts) 未区分 `401` 与 `5xx`；[sw.js](file:///d:/Dev/Project/AI/Blocko/apps/web/public/sw.js) 在 `activate` 注销自身；[main.rs](file:///d:/Dev/Project/AI/Blocko/apps/desktop-windows/src-tauri/src/main.rs) 缺失全局热键及窗口命令 | 影响多端离线韧性与桌面微件 AI 入口可用性 |

---

## 三、分维度 AI 功能改进提案详单

> 经跨维度去重与接口对齐，以下 4 大领域提案已消除重复设计（如统一将“自然语言快速新建”、“日历语义问答”与“自然语言视图导航”收拢至单一 `Cmd/Ctrl+K` 混合命令面板底座；将“空闲时段计算”下沉为共享的确定性原语 `findFreeIntervals`）。

### 领域 A：智能日程规划与交互体验（对应 `ux-scheduler`）

#### A1. 统一 `Cmd/Ctrl+K` 混合命令面板（自然语言 + 农历节气极速建块 / 导航过滤）
- **体验痛点**：新建日程需填写 `#event-modal` 中 7~9 个控件；面对“下周三立冬后第一天下午三点找老王复盘两小时”等中文农历/节气/相对时间表达需人工换算；顶栏无搜索与日期直达入口，月视图 `+8项` 格子拥挤难筛选。
- **AI 功能与交互设计**：
  - 按 `Ctrl/Cmd+K` 或点击顶栏极简唤醒按钮呼出单行浮动命令条（平时零占位）。
  - **创建意图**：输入文本实时解析出结构化预览胶囊（标题、起止时间、分类、`RRULE`、提醒、`[农历/节气换算来源提示]`），回车直接落盘，点“微调”带入 `#event-modal`。
  - **导航/过滤意图**（与 D2 共享同一入口）：输入“跳到下个节气”“只看本周研发评审”时，自动切换视图与选中日期或在月视图临时开启聚焦滤镜（解决 `+N项` 遮挡）。
- **现有代码/模块结合点**：
  - 扩展 [lunar.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/calendar/lunar.ts)：新增反向检索 `findSolarDateBySolarTermOrLunar()`，结合 `getHolidayStatus()` 精确解析节气/农历/调休补班日；
  - 新增 `@blocko/core` 本地规则优先解析器，长尾模糊句式再走 AI 输出并经 `CalendarEventSchema` ([event.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/models/event.ts)) 校验，回填 [event-modal.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/event-modal.ts)；
  - 视图跳转与临时过滤对接 [calendar-state.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-state.ts)。
- **轻量化契合度**：**极高**。平时零界面膨胀，80% 常见时间表达由本地正则 + 农历算法 0 延迟完成，无网络/无 Key 时无缝降级。
- **隐私与成本方案**：单次仅发脱敏短句 + 基准日期（`<200 Tokens`），本地规则命中则 **0 Token 消耗**。
- **优先级**：**P0**（创建解析与基础跳转）；**P2**（复杂语义聚焦过滤）。

#### A2. 空闲块探测与重叠冲突一键调解（Smart Slot Finder & Conflict Resolver）
- **体验痛点**：时间重叠（如实测 10:00–12:30 三重重叠）保存时无预警、无空闲时段推荐；周视图窄列多冲突块需点击 3 次才能编辑；侧边栏「顺延 15 分」按钮当前失效。
- **AI 功能与交互设计**：
  - **保存前非阻塞冲突条**：在 `event-modal.ts` 选择时间后本地秒级检测重叠，提示“与《团队周会》重叠 30 分钟”，并附 2~3 个推荐空闲芯片（如“今天 13:30–15:00 · 避开午休”）一键替换。
  - **智能顺延与当日重排**：修复 `preview.ts` 接入 `onPostpone` 后，若顺延 15 分钟会撞上下一个日程，提示“顺延至下一个完整空闲窗口（16:00）”；点击日视图“整理冲突块”时，AI 按事务刚性程度（如“牙医预约”固定、“代码重构”可移）在时间轴渲染**半透明幽灵预览框（Ghost Block）**，确认后写入并支持单步撤销。
- **现有代码/模块结合点**：
  - 在 [expander.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/rrule/expander.ts) / [timelineLayout.ts](file:///d:/Dev/Project/AI/Blocko/packages/ui/src/views/timelineLayout.ts) 沉淀确定性函数 `findFreeIntervals(events, range, minDurationMs)`；
  - 结合 [temporalTopology.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/layout/temporalTopology.ts) 已定义的 `SlotAction`（`POSTPONE`/`MOVE`）与修复后的 [preview.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-views/preview.ts) 触发重排。
- **轻量化契合度**：**高**。确定性算空闲窗口 + 轻量 AI 评估移动优先级 + 幽灵预览手动确认，严守“不擅自篡改日程”的自由度边界。
- **隐私与成本方案**：空闲探测 100% 本地计算（0 成本）；冲突调解仅传脱敏时间窗、分类与匿名 ID，不传备注正文。
- **优先级**：**P0**（前提先修复 `shared.ts` 全天/跨天渲染及 `preview.ts` `onPostpone` 接线）。

#### A3. 重复日程（RRULE）语义识别、农历周期与例外日期（EXDATE）自适应
- **体验痛点**：`#event-input-rrule` 仅支持 6 个写死公历选项，无法处理“每隔两周周二、遇法定节假日跳过”“农历每月十五”；修改或删除单次实例会直接破坏整条规则。
- **AI 功能与交互设计**：
  - 在重复规则下拉框增加「自定义 / AI 规则」：用户输入自然语言规则，AI 转译为标准 RFC 5545 `RRULE` + `EXDATE` 列表，并在弹窗下方展示“未来 3 次执行日期白话预览”。
  - 编辑/删除单个重复实例时提供轻量三选一气泡（仅本次 / 本次及之后 / 全部）；结合节假日补丁本地主动提示“本周日为调休补班日，是否自动为《周末例会》添加例外跳过？”。
- **现有代码/模块结合点**：
  - 扩展 [event.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/models/event.ts)（新增 `exdates?: number[]`、`recurrence_parent_id?: string`）；
  - 升级 [expander.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/rrule/expander.ts) 过滤 `exdates`，并联合 [lunar.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/calendar/lunar.ts) 支持节假日跳过与农历周期推演。
- **轻量化契合度**：**高**。沿用 RFC 5545 轻量扩展字段，不堆砌复杂的规则配置表单。
- **隐私与成本方案**：规则文本不含个人隐私，单次转化 `<150 Tokens`；节假日例外提醒 100% 本地运算，0 成本。
- **优先级**：**P1**。

#### A4. 上下文静默字段补全与动态“会前轻量简报”
- **体验痛点**：每次新建同类日程都要重选分类、时长与提醒提前量；通知触发时只有干瘪标题，缺乏上次会议遗留上下文（且 Web `web-notification.adapter.ts` 当前存在刷新丢失与 `setTimeout` 24.8 天溢出问题）。
- **AI 功能与交互设计**：
  - **输入态静默芯片**：输入标题停顿 400ms 后，基于本地历史习惯+语义在表单下方淡色展示建议芯片（如“建议：研发 · 90分钟 · 提前15分”），点按采纳、不点无干扰。
  - **会前 15 分钟微简报**：在通知横幅或侧边栏详情顶部，将本地检索到的同主题历史备注浓缩为 1~2 行准备要点（如“上次《架构评审》遗留：确认 PAL 接口参数”）。
- **现有代码/模块结合点**：
  - 重构 [web-notification.adapter.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/adapters/web-notification.adapter.ts) 为 24h 滚动调度窗口并支持删除/顺延取消；
  - 从 [event-store.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/event-store.ts) / [eventRepository.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/storage/eventRepository.ts) 本地匹配历史同名日程片段生成简报。
- **轻量化契合度**：**中高**。静默建议不抢输入焦点；滚动通知重构更是离线可靠性的必修补课。
- **隐私与成本方案**：简单分类/时长推荐走本地频次统计（0 Token）；会前简报仅将本地粗筛命中的 2~3 条脱敏备注送入小模型总结（`<250 Tokens`）。
- **优先级**：**P1**（滚动通知调度修复列为前置 P0）。

---

### 领域 B：模块化画布与皮肤创意体验（对应 `ux-canvas`）

#### B1. 沙盒闭环的 AI 皮肤工坊（自然语言 / 灵感图 → 零代码合规划布皮肤）
> **PRD 策略消解说明**：PRD v3.1 §1.3 注明“暂不开放用户自制皮肤与工坊，所有上线皮肤由官方美术团队打包签名”，但源码 [skin-settings.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/skin-settings.ts) 已存在 `#skin-import-json` 自定义导入。为兼顾生态保密/商业化与用户定制需求，建议将 AI 皮肤工坊拆分为两步走：**一期作为“官方基础主题的 Token 衍生调色板 / 内部美术提效工具”**（仅产出安全配色/排版参数衍生，不开放外部签名分发渠道）；**二期待 DLC 商店成熟后再向个人用户开放本地沙盒自用皮肤生成**。
- **体验痛点**：皮肤商店仅底部藏有原始 JSON 粘贴框，非开发者无法手动配置 50+ 个 CSS 变量且极易因漏写 `.blocko-` 作用域触发沙盒校验整体回退。
- **AI 功能与交互设计**：
  - 在 `#skin-store-modal` 首屏提供「AI 灵感配色/皮肤生成」：输入一句话描述（如“京都抹茶手账感、暖宣纸底色”）或本地上传壁纸提取主色板；
  - 右侧呈现**双态迷你实时预览窗**（月格 + 抽屉），支持一键切换拓扑骨架（`linear_grid` / `free_board` / `radial_ring`）与微调，点击即装配或导出标准 `manifest.json`。
- **现有代码/模块结合点**：
  - 严格对齐 [SKIN_PROTOCOL_SPEC.md](file:///d:/Dev/Project/AI/Blocko/SKIN_PROTOCOL_SPEC.md) 与 [skin-manifest-v4.7.json](file:///d:/Dev/Project/AI/Blocko/packages/skins/schemas/skin-manifest-v4.7.json)，AI 仅输出结构化 JSON + Tokens，**绝不生成 JS**；
  - 生成产物自动经 [scanner.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/skin/sandbox/scanner.ts) 与 [cssValidator.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/skin/sandbox/cssValidator.ts) 校验，若命中作用域/禁用规则由本地 AST 补全或回喂自动自愈修复，最后走 `validateAndBuildCustomSkinItem` ([skin-settings.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/skin-settings.ts))。
- **轻量化契合度**：**极高**。产出仍是标准纯静态 `DlcSkinItem`，不增任何 JS 运行时包袱。
- **隐私与成本方案**：图片主色板提取（中位切分/K-Means）100% 浏览器 Canvas 本地运行，原图不上传；文本生成采用基于内置皮肤的增量 Token Diff Schema（约 25 个核心变量，`500~800 Tokens/次`）。
- **优先级**：**P1**（一期作官方衍生调色与内部工坊提效，二期开放个人本地沙盒创作；需配合先消除原始 JSON 报错晦涩问题）。

#### B2. 无障碍对比度自动守护与智能视觉调优（Auto-A11y & Token Repair）
- **体验痛点**：实测 `parchment-scrapbook` 顶栏浅灰农历字（`#a8a29e`）在米白底色上对比度不足；AI 或手工自定义皮肤极易产生文字与底色撞色、角标难以辨认的问题。
- **AI 功能与交互设计**：
  - 在皮肤设置提供轻量「护眼对比度守护」开关：当 `--text-muted` / `--solar-term-color` / `--badge-*-text` 与背景对比度低于 WCAG AA（4.5:1）时，无感提示“2 处文字可读性偏低，是否保留色相仅微调明度？”并支持预览切换。
- **现有代码/模块结合点**：
  - 扩展 [skin-settings.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/skin-settings.ts) 中已有的 `resolveSkinThemeMode` 亮度算法为通用 WCAG 对比度校验器；
  - 作为 `validateTokens` 之后、`DesignTokensInjector` 之前的后处理微调层，直接修补 `DlcSkinItem.tokens`。
- **轻量化契合度**：**极高**。95% 场景为本地数学 OKLCH 明度投影（`<2ms`），零弹窗打扰、不破坏原皮肤风格。
- **隐私与成本方案**：纯本地确定性色彩计算 **0 隐私风险、0 Token 成本**。
- **优先级**：**P0**（开发成本极低，直接修复现存内置皮肤可读性瑕疵并作为所有皮肤生成安全底线）。

#### B3. 自由画布与星盘的 AI 空间整理、视觉聚类与轨道摘要
- **体验痛点**：`free_board` 拖拽便签后容易杂乱且无整理/撤销按钮；`radial_ring` 星盘圆环只能显示极小圆点与短弧，难以分辨每日/每月忙闲密度与日程主题。
- **AI 功能与交互设计**：
  - **前提底座打通**：先将 Web 端 [freeboard.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-views/freeboard.ts) / [radial.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-views/radial.ts) 接入 `CanvasTopologyHost` ([host.ts](file:///d:/Dev/Project/AI/Blocko/packages/ui/src/canvas/topology/host.ts)) 与 `CanvasHistoryManager` ([historyManager.ts](file:///d:/Dev/Project/AI/Blocko/packages/ui/src/canvas/historyManager.ts))，补齐缩放平移与 `Ctrl+Z` 撤销。
  - **Free Board 智能空间整理**：右上角提供单一「空间整理」胶囊按钮，支持“按主题聚类分区 / 按时间瀑布对齐 / 恢复矩阵”，以虚线框预览新坐标，确认落盘且支持一键撤销。
  - **Radial Ring 智能摘要**：AI 将当日/当月高频事件浓缩为 2~4 字星轨短标签或聚簇弧段权重，提升圆环信息穿透力。
- **现有代码/模块结合点**：
  - 扩展 `CanvasHistoryManager` 支持 `BATCH_MOVE` 事务命令，结合 `host.ts` 的磁吸与 AABB 碰撞避让；
  - 在修复 `timeline-views.css` 1468px 截断与 `year-view.css` 拉伸缺陷后，升级 `freeboard.ts` 与 `radial.ts`。
- **轻量化契合度**：**高**。不引入重型白板工具栏，用户拖拽自由权始终最高，AI 只做按需整理的坐标建议。
- **隐私与成本方案**：仅发送 `{ sliceId, category, priority, duration_ratio }` 脱敏元数据，不传事件正文（`<300 Tokens/次`）。
- **优先级**：**P1**。

#### B4. 节气・负载・专注态驱动的情境自适应动态皮肤（Adaptive Skin Engine）
- **体验痛点**：[month.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-views/month.ts) 已注入 `--slot-count-load`、`--slot-time-load` 和 `.solar-term`，但 5 套内置皮肤均呈静态表现，未能响应用户忙闲负荷与中华廿四节气时令变化。
- **AI 功能与交互设计**：
  - 在皮肤设置提供可选的「情境自适应」开关：
    - **廿四节气微调**：节气当天（如实测中的立冬、小雪）加载 AI 预烘焙的微调 Token 补丁（冷霜蓝灰/暖银杏点缀）注入 `data-solar-term`；
    - **负荷感知与拓扑引导**（与 D4 共享信号源）：连续高负荷（`time_load > 0.75`）或当日出现 $\ge 3$ 重时间冲突时，柔化非核心块背景饱和度凸显留白；在自由/星盘拓扑下出现高频卡点日程时，温和提示“是否切换线性时间轴视图以精确卡点？”。
- **现有代码/模块结合点**：
  - 消费 [lunar.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/calendar/lunar.ts) 节气与 [temporalTopology.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/layout/temporalTopology.ts) `SlotSummary`；
  - 扩展 [stateMachine.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/skin/stateMachine.ts) 增加轻量 `applyTokenPatch` 合并层（异常仍原子回退 `rollbackToDefault`）。
- **轻量化契合度**：**中高**。纯粹通过 CSS 变量热补丁实现，零 DOM 重建，严格守护 `<16ms` 帧预算。
- **隐私与成本方案**：节气 Token 补丁可随包预烘焙或极低频缓存；负载计算 100% 本地确定性运行，**几乎 0 API 成本、0 隐私外泄**。
- **优先级**：**P1**。

#### B5. AI 矢量异形剪裁徽章与轻量化 CSS 微动效生成器
- **体验痛点**：[SKIN_PROTOCOL_SPEC.md](file:///d:/Dev/Project/AI/Blocko/SKIN_PROTOCOL_SPEC.md) §2 规划了 `shapes.svg`（异形 `clip-path`）与完成打卡动效，但当前内置皮肤均缺乏自定义 SVG 贴纸与打勾微动效，个性化上限受限于圆角矩形。
- **AI 功能与交互设计**：
  - 在进阶外观定制中，输入风格词（如“手账波浪撕纸边缘 + 蜡封紧急徽章 + 星尘打勾动效”），生成纯矢量 `<clipPath>` / `<svg>` 与 GPU 合成的纯 CSS `@keyframes` 动效包。
- **现有代码/模块结合点**：
  - 强制经 [scanner.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/skin/sandbox/scanner.ts) L234 `validateSvg` 扫描（禁 `<script>`、`on*`、`<foreignObject>` 与 SMIL 动画）；
  - 动效严格对齐 [CANVAS_ENGINE_SPEC.md](file:///d:/Dev/Project/AI/Blocko/CANVAS_ENGINE_SPEC.md) 的 `opening`/`closing` 状态机与 `on_toggle_complete` 单次触发钩子。
- **轻量化契合度**：**中**。必须限制 SVG 节点数量与字节大小，并优先输出纯 CSS `@keyframes`（避免引入重型 Lottie/Rive 运行时膨胀体积）。
- **隐私与成本方案**：仅发纯粹视觉关键词（0 隐私数据，`<600 Tokens`），内置 6~8 套零成本基础几何 SVG 模板。
- **优先级**：**P2**。

---

### 领域 C：跨端效率、桌面微件与本地隐私架构（对应 `ux-multiplatform`）

#### C1. Windows `Win+Alt+C` 真全局唤起 + `mini-widget` 剪贴板/截图极速捕获浮窗
- **体验痛点**：收到微信/飞书/邮件安排时，桌面端 `Win+Alt+C` 在窗体失焦后无法唤起（仅 Web 页面 `keydown` 监听）；`320×480` `mini-widget` 窗口无专属精简 UI 且 Tauri 置顶/托盘命令未实现。
- **AI 功能与交互设计**：
  - 注册系统级全局快捷键及系统托盘 `"new"` 菜单直达 `[data-window-mode="mini-widget"]` 极简悬浮捕获窗；
  - 唤起时自动读取剪贴板文本（或支持 `Ctrl+V` 贴入聊天截图），流式生成结构化日程预览卡片（标题、起止时间、标签、地点/会议号、同日冲突预警），回车确认写入并触发原生调度。
- **现有代码/模块结合点**：
  - [main.rs](file:///d:/Dev/Project/AI/Blocko/apps/desktop-windows/src-tauri/src/main.rs) 补全系统级全局快捷键、`set_always_on_top`/`minimize_to_tray`/`close_window` 命令、托盘 `"new"`/`"today"` 分支及剪贴板访问；
  - [tauri-window.adapter.ts](file:///d:/Dev/Project/AI/Blocko/apps/desktop-windows/src/adapters/tauri-window.adapter.ts) 与桌面端 `template.ts` 落地 `mini-widget` 专属胶囊视图；
  - 调用共享的 `@blocko/ai` 自然语言解析端口生成草案。
- **轻量化契合度**：**极高**。激活早已在 [tauri.conf.json](file:///d:/Dev/Project/AI/Blocko/apps/desktop-windows/src-tauri/tauri.conf.json) 规划却闲置的 `widget` 规格，实现“热键 → 预览 → 回车”3 秒极速闭环。
- **隐私与成本方案**：文本优先本地规则解析；截图调用 Windows 原生 `Windows.Media.Ocr` 本地提取纯文本并脱敏，**原始截图绝不出本地**。
- **优先级**：**P0**。

#### C2. 基于 `@blocko/pal` 与 `dataPrivacy.ts` 的本地优先脱敏 AI 双轨底座
- **体验痛点**：日程文本高频包含会议密码、手机号、客户姓名等高敏 PII；三端各自请求云端模型会破坏跨端解耦原则、产生高额集中式 API 成本；且当前 `#btn-wipe-data` 存在 IndexedDB 数据复活漏洞。
- **AI 功能与交互设计**：
  - 在三端 `#settings-modal`（数据备份与隐私安全）提供「智能引擎与隐私」配置：**纯离线端侧轨**（Ollama / 桌面端本地模型 / WebLLM）与 **BYOK 云端轨**（用户自带 Key + 脱敏屏障）；
  - 发送云端前自动执行本地脱敏并在界面给出脱敏指示；修复全端物理擦除彻底销毁所有存储与 AI 缓存。
- **现有代码/模块结合点**：
  - 在 [packages/pal/src/index.ts](file:///d:/Dev/Project/AI/Blocko/packages/pal/src/index.ts) 新增 `IAiModelProvider`、`IPrivacyRedactor`、`IMultimodalCapturePort` 端口定义；
  - 扩展 [dataPrivacy.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/export/dataPrivacy.ts) 增加 `sanitizeTextForAi()`（本地正则/实体映射替换 `[PHONE_1]`/`[URL_1]`/`[PERSON_1]` 并在端侧还原）及跨端 `shredAllLocalData()`（补全清理 IndexedDB `BlockoLocalDB`、`localStorage` 与 BYOK Key）。
- **轻量化契合度**：**极高**。零耦合 PAL 抽象，各端按算力渐进增强，不引入任何云端强依赖。
- **隐私与成本方案**：敏感原值不出端；BYOK + 端侧 Ollama 使 Blocko 服务端 AI 推理成本趋近于 **0**。
- **优先级**：**P0**（所有 AI 提案的安全与架构前置底座）。

#### C3. 外部 `.ics` / JSON 导入与 AI 语义去重、打标签及冲突清洗
- **体验痛点**：三端目前仅支持导出（[calendarExporter.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/export/calendarExporter.ts)），无导入入口；且导出的 `.ics` 缺失 `TZID` 与 `CATEGORIES`。从 Apple/Google/飞书日历迁移时极易出现跨端重复日程、无分类及冲突堆叠。
- **AI 功能与交互设计**：
  - 在 `#settings-modal` 增加「导入 `.ics` / JSON」入口；
  - 解析后弹出轻量「迁移预检抽屉」：本地完成时间轴碰撞扫描与 `UID` 精确去重；AI 仅对“时间重合且标题模糊相似”的候选组给出对比合并建议（保留已有 / 合并备注 / 跳过），并自动映射 `work/dev/life/health` 分类与降级提示无法兼容的复杂 `RRULE`。
- **现有代码/模块结合点**：
  - 在 `packages/core/src/export/` 新增 `CalendarImporter`，并修补 `calendarExporter.ts` 补全 `CATEGORIES` 与 RFC 5545 字符转义；
  - 接入三端 `event-store.ts` 事务写入与通知重算。
- **轻量化契合度**：**高**。仅作为低频迁移向导按需触发，日常界面零负担。
- **隐私与成本方案**：RFC 5545 解析、UID 去重与区间冲突扫描 100% 本地完成（0 成本）；仅模糊候选组标题脱敏后请求轻量模型（`<200 Tokens`）。
- **优先级**：**P1**。

#### C4. 移动端「系统分享扩展 + 语音/拍照」碎片速记
- **体验痛点**：移动端 [AndroidManifest.xml](file:///d:/Dev/Project/AI/Blocko/apps/mobile/android/app/src/main/AndroidManifest.xml) 仅监听 `MAIN/LAUNCHER`，外出收到微信接龙、高铁短信或线下海报时必须手动切回 App 填写全屏长表单，易漏设闹钟。
- **AI 功能与交互设计**：
  - **系统分享直达**：Android 注册 `ACTION_SEND`（文本/图片）意图接收（iOS 对应 Share Extension），外部分享到 Blocko 直接弹出半屏 AI 结构化确认卡片；
  - **FAB 多模态**：长按移动端右下角 `#m-btn-add` 滑出「语音速记」与「拍照识别」气泡，确认写入后自动交由 `MobileSlidingWindowScheduler` 注册硬件 RTC 闹钟。
- **现有代码/模块结合点**：
  - 扩展 `AndroidManifest.xml` 与 `MainActivity.java` 接收 `ACTION_SEND`；
  - 扩展 [apps/mobile/src/modules/template.ts](file:///d:/Dev/Project/AI/Blocko/apps/mobile/src/modules/template.ts) 与 `event-modal/`，复用 [services.ts](file:///d:/Dev/Project/AI/Blocko/apps/mobile/src/modules/services.ts) 硬件闹钟调度与权限检查。
- **轻量化契合度**：**高**。复用既有 FAB 与底部 Sheet 交互语言，不增加导航层级。
- **隐私与成本方案**：优先调用 OS 原生离线语音识别（Android `SpeechRecognizer` / iOS `SFSpeechRecognizer`）与端侧 ML Kit OCR 提取文本，原图与音频不上传云端。
- **优先级**：**P1**。

#### C5. 跨端离线自愈与云同步字段级冲突 AI 智能合并
- **体验痛点**：[apps/server/src/routes/sync.ts](file:///d:/Dev/Project/AI/Blocko/apps/server/src/routes/sync.ts) 采用整条事件级 LWW，双端修改不同字段会静默互相覆盖；Web `sw.js` 自毁导致断网不可用；`auth-state.ts` 在后端 `5xx` 时误清空本地凭证。
- **AI 功能与交互设计**：
  - 先修复基础链路（恢复 `sw.js` 静态外壳离线缓存、`auth-state.ts` 仅 `401` 清会话、桌面端补齐 API Base URL、服务端升级增量拉取与字段级时间戳合并）；
  - 当双端并发改写同一文本字段（如双方均修改了 `notes` 或 `title`）无法靠字段级 LWW 自动合并时，在同步状态胶囊旁提示“1 处并发编辑冲突”，点击弹出极简 Diff 卡片并提供 AI 一键融合版本。
- **现有代码/模块结合点**：
  - [sync.ts](file:///d:/Dev/Project/AI/Blocko/apps/server/src/routes/sync.ts)、各端 `sync-manager.ts` / `auth-state.ts`、[sw.js](file:///d:/Dev/Project/AI/Blocko/apps/web/public/sw.js)。
- **轻量化契合度**：**中高**。99% 场景靠确定性字段合并解决，AI 仅在极低频文本并发冲突时介入。
- **隐私与成本方案**：文本冲突合并按需脱敏发送（`<200 Tokens`），常规同步 0 Token。
- **优先级**：**P2**（基础同步修复与 `5xx` 防误清会话列为前置 P0）。

---

### 领域 D：个人复盘、目标管理与认知洞察体验（对应 `ux-insights`）

#### D1. 本地结构化时间聚类 + 按需 AI 周/月/年复盘卡片
- **体验痛点**：周视图与年视图完全无法回答“这周深度工作占比多少？”“本月时间主要花在哪里？”“计划 vs 实际偏差如何？”。
- **AI 功能与交互设计**：
  - 不新建重型统计仪表盘，直接复用右侧 `#blocko-global-preview-host` 抽屉：在周视图顶部增加「本周复盘」胶囊、在年视图点击月份展开的 `.part-month-preview` 顶部增加分类耗时条与完成率统计；
  - 精确时间统计 100% 本地秒算呈现，下方附带折叠态 **[AI 生成复盘洞察]** 按钮，按需生成投入结构诊断、延期模式发现与下周微调建议（支持连同统计导出）。
- **现有代码/模块结合点**：
  - 扩展 [temporalTopology.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/layout/temporalTopology.ts) 的 `SlotSummary` 与 `MonthClusterContext`（汇总 `category_minutes`、`completed_minutes`、`deep_work_minutes`，并与 [yearMatrix.ts](file:///d:/Dev/Project/AI/Blocko/packages/ui/src/views/yearMatrix.ts) 打通）；
  - 修复 [preview.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-views/preview.ts) 月度列表未展开 RRULE 的口径分裂；
  - [event.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/models/event.ts) 可选增加 `actual_end_timestamp?`、`rescheduled_count?`、`focus_depth?: 'deep' | 'shallow'`（向后兼容）。
- **轻量化契合度**：**极高**。统计聚合 `<5ms` 不影响冷启动，遵循 `SKIN_PROTOCOL_SPEC` 原子零件规范可被皮肤包重排，AI 懒加载触发。
- **隐私与成本方案**：日常时间聚类 0 网络、0 Token；AI 复盘仅在用户点击时发送聚合后的统计 JSON 或脱敏标题（单次 `<500 Tokens`）。
- **优先级**：**P0**。

#### D2. 混合式自然语言日历问答、语义检索与年视图真忙碌热度修正
- **体验痛点**：全界面无搜索与问答能力，无法解答“上季度做过哪些设计评审？”“下月连续 2 小时以上空闲在哪？”；且因每日重复习惯使年视图 `12月` 31 天全部同等高亮，严重误导空闲判断。
- **AI 功能与交互设计**：
  - 复用 `Cmd/Ctrl+K` 命令面板（与 A1 合一入口）：输入问答时，混合意图解析器将“时间+关键词/空闲时长约束”转译为本地查询，以轻量化 `EventSlice` 或空闲时段胶囊返回结果，点击直达日期并呼出侧边栏；
  - 修复 [year.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-views/year.ts) 布尔染色逻辑，改用 `time_load` 分级热度渲染（如 1h 跑步浅淡提示 vs 8h 满载深色高亮）。
- **现有代码/模块结合点**：
  - 复用共享的 `findFreeIntervals` ([expander.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/rrule/expander.ts))；
  - 扩展 [eventRepository.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/storage/eventRepository.ts) `EventFilter`（支持 `keyword`/`statuses`）及 [schema.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/storage/schema.ts) SQLite v2 迁移引入 FTS5 索引（Web IndexedDB 配内存倒排过滤）；
  - 升级 `year.ts` 传入 `entities` 至 `yearMatrix.ts` 消费 `time_load`。
- **轻量化契合度**：**极高**。90% 查询转译为本地 `EventFilter` + `findFreeIntervals` 执行，毫秒响应，日程原文不出端。
- **隐私与成本方案**：混合路由使仅极少数模糊语义查询才可选用本地 Embedding 或 BYOK 语义重排，大幅降本。
- **优先级**：**P0**。

#### D3. Goal-to-Block 目标自动拆解与画布幽灵预览排程
- **体验痛点**：[block.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/models/block.ts) 与 PRD 规划了 `countdown` 与模块化时间块，但面对“下周五前完成 Tauri 压测（约需 6 小时）”等截止目标，用户仍需手工寻找零散空档逐日创建。
- **AI 功能与交互设计**：
  - 在 `#event-modal` 顶部增加轻切换 Tab **[目标拆解]**（或从 `Cmd+K` 触发）：输入目标、截止日期与预估总耗时；
  - AI 结合本地 `findFreeIntervals` 算出的真空闲槽位，在周/月视图渲染**半透明幽灵预览块（`status: 'TENTATIVE'`）**并可关联生成 1 个 `countdown` 倒计时块；底部浮条提供 **[全部确认落地]** / **[重排避开晚间]** / **[一键撤销]**。
- **现有代码/模块结合点**：
  - 天然复用 `CalendarEvent.status === 'TENTATIVE'`（确认转为 `CONFIRMED` 前绝不向 OS 注册硬件闹钟）；
  - 扩展 `CanvasHistoryManager` ([historyManager.ts](file:///d:/Dev/Project/AI/Blocko/packages/ui/src/canvas/historyManager.ts)) 支持批量事务 `BatchScheduleCommand` 原子撤销；
  - 落地 [indexeddb-storage.adapter.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/adapters/indexeddb-storage.adapter.ts) 的 `canvas_blocks` 存储以承接 `countdown` 块。
- **轻量化契合度**：**高**。“沙盒草稿预览 → 确认落盘 → 一键回滚”全流程可逆，完美释放 Blocko “时块”模块化价值。
- **隐私与成本方案**：向模型仅传递目标文本 + **纯时间戳忙碌矩阵**（剥离现有日程标题与备注），单次 `<400 Tokens`。
- **优先级**：**P1**（依赖 P0 的 `findFreeIntervals` 与 `canvas_blocks` 存储打通）。

#### D4. 非侵入式认知负荷护栏与 `habit_tracker` 自适应纠偏
- **体验痛点**：连续多日超负荷或高频加班缺乏感知护栏；“每天跑步”等习惯打卡型事件直接污染工作忙碌度统计，且漏打后易致用户断签放弃（直接影响 PRD 北极星指标 D30 留存率）。
- **AI 功能与交互设计**：
  - **负荷微光护栏**：当单日排期 $>9\text{h}$ 或连续 3 天 `time_load > 0.75`，仅在格角与侧边栏顶部呈现柔和琥珀提示（**严禁弹出打断模态框**），点击“缓解”可一键将非核心块转为 `TENTATIVE` 或顺延至次日空闲槽（视觉渲染与 B4 共享状态机）。
  - **`habit_tracker` 陪伴与 RRULE 自适应**：激活 `block.ts` 预定义的 `habit_tracker` 微件（与硬日程区分负荷权重）。当某习惯近 14 天完成率 $<40\%$ 且频频与特定时段冲突时，卡片底部出现 1 句无压迫感微建议（如“周中 18:30 跑步常与工作延误冲突，试改为『每周二/四/六 19:00』？”），支持一键预览改写 `rrule`。
- **现有代码/模块结合点**：
  - 消费 [temporalTopology.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/layout/temporalTopology.ts) `time_load`/`lane_total` 驱动 [stateMachine.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/skin/stateMachine.ts) 动态视觉；
  - 细化 [block.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/models/block.ts) `habit_tracker` 结构，在 [year.ts](file:///d:/Dev/Project/AI/Blocko/apps/web/src/modules/calendar-views/year.ts) 统计热度时支持降权/过滤习惯类事件。
- **轻量化契合度**：**极高**。被动微弱光感暗示 + 按需启用的画布陪伴块，不占用主视图像素。
- **隐私与成本方案**：负荷阈值与打卡率统计 100% 本地确定性运行（0 成本）；仅生成纠偏文案时每周极低频推理（`<200 Tokens/周`）。
- **优先级**：**P1**（负荷护栏，代码已有 70% 基础）；**P2**（`habit_tracker` 陪伴与自适应纠偏）。

---

## 四、跨维度去重后的 AI 功能实施优先级路线图

### 阶段 0：前置基础修复（BUG-01 ~ BUG-06 已完成，剩余 1 项通知重构待办）
在上线任何 P0 AI 功能前，必须先修补实测发现的结构性缺陷（BUG-01 ~ BUG-06 已全部合入 `main`，剩余通知窗口重构属 A4 前置项）：
- [x] ✅ **已修复** (`4a2ba70`) 修复 GDPR 物理擦除假清理（Web/Mobile/Desktop 擦除同步清空 IndexedDB `BlockoLocalDB`）与 `canvas_blocks` IndexedDB v2 落盘；
- [x] ✅ **已修复** (`19acd21`, `4a2ba70`) 修复 `preview.ts` 侧边栏漏传 `onPostpone`/`onToggleStatus` 与年视图月度预览漏算 `expandOccurrences`；
- [x] ✅ **已修复** (`d806805`) 修复 `shared.ts` 跨天事件 30 分钟截断与全天事件 1440px 占列挤压；
- [x] ✅ **已修复** (`7722fda`) 修复 Web 端星盘周/日/年 CSS 尺寸缺陷、手账皮肤残留星期栏，并接入 `CanvasTopologyHost`/`CanvasHistoryManager`；
- [ ] ⏳ **待修复**（属 A4 前置项，不在 BUG-01 ~ BUG-06 范围内）重构 Web `web-notification.adapter.ts` 为滚动 24h 调度窗口防溢出；
- [x] ✅ **已修复** (`af31448`) 修复 `auth-state.ts` 仅 `401` 清凭证、恢复 `sw.js` 离线外壳缓存及补全 Tauri 桌面端窗口命令与全局热键（Rust `cargo check` 待本机安装工具链复核）。

### 跨维度去重总路线图（P0 / P1 / P2）

| 优先级 | 去重后统一功能模块 | 归并来源 | 用户价值 | 开发复杂度 | 涉及包 / 端 | 建议阶段 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P0** | **本地优先隐私脱敏与 PAL AI 双轨底座** (`IAiModelProvider` / `IPrivacyRedactor` / BYOK + 端侧) | C2 | ★★★★★（安全底线与零服务器算力成本） | 中 | `packages/pal`、`packages/core/export`、Web/Desktop/Mobile 设置模块 | **Phase 1（底座先行）** |
| **P0** | **统一 `Cmd/Ctrl+K` 混合命令面板（自然语言/农历建块 + 日历问答 + 空闲探测）** | A1 + D2 | ★★★★★（解决录入繁琐、无搜索与农历换算三大最高频痛点） | 中 | `packages/core` (`lunar`, `rrule`, `eventRepository`)、`apps/web/desktop/mobile` | **Phase 1（核心体验）** |
| **P0** | **本地共享 `findFreeIntervals` + 冲突预警与一键顺延调解** | A2 + D2/D3底座 | ★★★★★（消除冲突盲区、盘活失效的顺延交互） | 低-中 | `packages/core` (`expander`, `temporalTopology`)、`packages/ui`、`apps/web` (`preview`, `event-modal`) | **Phase 1（核心体验）** |
| **P0** | **本地时间聚类 + 按需 AI 周/月/年复盘卡片 & 年视图真热度修正** | D1 + D2 | ★★★★☆（补齐“记录→洞察”闭环，修复年视图误导） | 低-中 | `packages/core` (`temporalTopology`)、`packages/ui` (`yearMatrix`)、`apps/web` (`year`, `preview`) | **Phase 1（核心体验）** |
| **P0** | **Windows `Win+Alt+C` 真全局热键 + `mini-widget` 剪贴板/OCR 捕获窗** | C1 | ★★★★★（盘活闲置微窗，实现桌面 3 秒极速捕获） | 中-高 | `apps/desktop-windows/src-tauri` (`main.rs`)、`apps/desktop-windows/src`、`packages/pal` | **Phase 1（桌面旗舰）** |
| **P0** | **无障碍对比度自动守护（Auto-A11y OKLCH 校验修补）** | B2 | ★★★★☆（极低成本修复手账/暗黑可读性并兜底未来皮肤） | 低 | `packages/core/skin/sandbox`、`apps/web` (`skin-settings`) | **Phase 1（快速胜利）** |
| **P1** | **Goal-to-Block 目标自动拆解与幽灵预览排程（含批量 `Undo`）** | D3 | ★★★★☆（高度发挥“时块”特色，降低大目标拖延） | 中 | `packages/core` (`models/block`, `event`)、`packages/ui` (`historyManager`)、Web/Desktop | **Phase 2（智能增强）** |
| **P1** | **基于 `time_load` 的非侵入式过载护栏与节气/专注动态皮肤** | B4 + D4 | ★★★★☆（盘活已有负载与廿四节气信号，提供温度感与防倦怠） | 低-中 | `packages/core` (`lunar`, `temporalTopology`, `skin/stateMachine`)、`packages/ui`、`apps/web` | **Phase 2（差异化特色）** |
| **P1** | **RRULE 自然语言规则、农历周期与例外日期 (`EXDATE`/节假日) 自适应** | A3 | ★★★★☆（填补隔周/农历/调休跳过等中国高频重复规则空白） | 中 | `packages/core` (`models/event`, `rrule/expander`, `calendar/lunar`)、各端 `event-modal` | **Phase 2（排程深化）** |
| **P1** | **自由画布 & 星盘 AI 空间整理、聚类分区与轨道短标签摘要** | B3 | ★★★★☆（解决手账拖乱难收与星盘信息密度过低痛点） | 中 | `packages/ui/src/canvas` (`host`, `historyManager`)、`apps/web` (`freeboard`, `radial`) | **Phase 2（画布深化）** |
| **P1** | **外部 `.ics`/JSON 迁移去重清洗 + 移动端分享扩展/语音拍照速记 + 静默字段补全** | C3 + C4 + A4 | ★★★★☆（打通外部数据迁入与移动端碎片采集，完善会前简报） | 中-高 | `packages/core/export`、`apps/mobile` (`AndroidManifest`, `MainActivity`, `template`)、全端 | **Phase 2（多端生态）** |
| **P1** | **沙盒闭环 AI 皮肤工坊（一期：官方衍生调色与内部提效；二期：个人本地工坊）** | B1 | ★★★★★（释放皮肤协议生产力，兼顾 PRD 官方 DLC 边界） | 中-高 | `packages/core/skin/sandbox` (`scanner`, `cssValidator`)、`packages/skins`、`skin-settings` | **Phase 2→3（政策渐进）** |
| **P2** | **自然语言视图导航与高密度日程聚焦滤镜** | A1 延展 | ★★★☆☆（缓解月视图 `+8项` 拥挤遮挡） | 低 | `apps/web` (`main.ts`, `calendar-state.ts`) | **Phase 3（体验打磨）** |
| **P2** | **`habit_tracker` 轻量陪伴块与习惯 RRULE 自适应纠偏** | D4 延展 | ★★★☆☆（提升 D30 留存，分离习惯与硬日程负荷） | 中 | `packages/core` (`models/block`)、`apps/web` (`freeboard`, `year`, `indexeddb`) | **Phase 3（留存增强）** |
| **P2** | **AI 矢量 `clipPath` 贴纸徽章与纯 CSS 微动效生成** | B5 | ★★★☆☆（补足手账异形视觉与完成动效生态） | 中 | `packages/core/skin/sandbox/scanner.ts` (`validateSvg`)、`SKIN_PROTOCOL_SPEC` | **Phase 3（审美延展）** |
| **P2** | **云同步字段级并发冲突 AI 智能合并** | C5 | ★★☆☆☆（仅极端并发文本编辑时兜底融合） | 中 | `apps/server/src/routes/sync.ts`、各端 `sync-manager.ts` | **Phase 3（协同兜底）** |

---

## 五、轻量化 AI 技术架构落地建议

为避免 AI 能力导致 Blocko 体积膨胀（守护 Web $< 8\text{MB}$、桌面 $< 15\text{MB}$ 与冷启动 $\le 120\text{ms}$ 红线），提出以下可落地的轻量化架构方案：

### 5.1 增设 `@blocko/ai`（懒加载）与 `@blocko/pal` 端口抽象
在 [packages/pal/src/index.ts](file:///d:/Dev/Project/AI/Blocko/packages/pal/src/index.ts) 现有 `IStorageDriver` / `INotificationScheduler` / `IThemeSandbox` / `IWindowService` 四大端口基础上，新增三组纯接口契约（不绑定具体 SDK，保持主包零体积增量）：
- **`IAiModelProvider`**：统一 `completeStructured<T>(schema, prompt)` 与 `isAvailable()`，各端通过动态 `import('@blocko/ai')` **按需懒加载**（首屏冷启动 0 执行）。
- **`IPrivacyRedactor`**：统一敏感字段脱敏与还原契约。
- **`IMultimodalCapturePort`**：封装桌面端 `Windows.Media.Ocr` / 剪贴板、移动端 `SpeechRecognizer` / ML Kit OCR / `ACTION_SEND`。

### 5.2 本地优先混合调度管线（Hybrid Local-First Pipeline）
```text
[用户输入 / 捕获内容]
   │
   ▼  (1) 确定性本地引擎 (<5ms, 0 Token, 100% 离线)
[正则 + lunar.ts 农历/节气反查 + findFreeIntervals + EventFilter]
   ├─ 命中高置信度意图 ──▶ 直接生成预览胶囊 / 查询结果
   │
   ▼  (2) 长尾复杂语义：隐私脱敏屏障 (dataPrivacy.ts)
[sanitizeTextForAi(): 本地替换手机号/邮箱/URL/人名 → 占位符映射表]
   │
   ├─ 轨道 A (零成本离线): 端侧 Ollama / WebLLM / 系统原生小模型
   └─ 轨道 B (BYOK 云端): 用户自带 Key 调用轻量模型 (Strict JSON Schema)
   │
   ▼  (3) 端侧还原 + 安全校验 + 沙盒预览
[本地还原占位符] ─▶ [Zod Schema / SkinSecurityScanner 校验] ─▶ [TENTATIVE 幽灵预览 / Ghost Block]
   │
   ▼  (4) 用户显式确认后落盘 & 接入可逆撤销栈
[CanvasHistoryManager 事务入栈] + [仅 CONFIRMED 才注册 OS 硬件闹钟]
```

### 5.3 隐私脱敏与 GDPR 彻底擦除加固（`dataPrivacy.ts`）
1. **本地脱敏与映射还原**：在 [dataPrivacy.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/export/dataPrivacy.ts) 中新增 `sanitizeTextForAi()`，在请求离开端侧前将手机号、邮箱、URL、会议口令及用户自定义词表替换为 `[PHONE_1]`、`[URL_1]` 等占位符，待模型返回结构化日程 JSON 后在内存还原，避免明文隐私外泄；对于“目标拆解”“冲突重排”“画布聚类”等场景，**仅向模型传递脱敏后的时间戳矩阵与分类枚举**，严禁传递日程正文与备注。
2. **修复三端彻底擦除闭环**：立即补齐 `DataPrivacyManager` 与前端 IndexedDB 的联调，点击“清空本地所有数据”时同时清空 SQLite、IndexedDB（`BlockoLocalDB`）、`localStorage`、本地 BYOK API Key 密文及 AI 预览缓存，杜绝刷新复活。

### 5.4 AI 批量操作接入可逆撤销栈（`historyManager.ts`）
当前 [historyManager.ts](file:///d:/Dev/Project/AI/Blocko/packages/ui/src/canvas/historyManager.ts) 的 `CanvasCommand` 仅支持单 `blockId` 的 `'ADD' | 'UPDATE' | 'DELETE' | 'MOVE'`，且默认仅维护画布块。建议：
- 扩展支持 **`BATCH` 复合事务命令**（包裹一组 `CanvasCommand` 及关联的 `CalendarEvent` 快照），使 Goal-to-Block 批量排程、冲突一键重排、AI 自由画布聚类整理均可**单步 `Ctrl+Z` 原子回滚**；
- 配合 `CalendarEvent.status = 'TENTATIVE'` 沙盒态，确保在用户确认落盘前**绝不触发** `INotificationScheduler` 向 OS 注册闹钟，撤销时同步原子注销提醒。

### 5.5 端侧模型与 BYOK 零运维成本策略
- **绝对不自建中心化免费大模型网关**（规避高额推理账单与隐私合规审计风险）。
- **默认免费可用**：确保 80% 核心智能体验（农历/节气反查、空闲块探测、局部统计聚类、时间冲突提示、WCAG 对比度校准、节假日例外提醒）**无需任何 API Key 即可离线免费使用**。
- **进阶增强双轨**：桌面端优先支持一键探测本机 **Ollama**（Zero-Cost / Zero-Leak）；Web 与移动端支持用户 **BYOK（自带 OpenAI 兼容接口 / Gemini / DeepSeek 等轻量模型 Key）**，Key 仅加密存储于系统级安全硬件（DPAPI / Keychain / KeyStore）或本地安全存储，绝不上传 Blocko 服务端。

---

## 六、风险与反模式警示（保护 Blocko 的轻量与高自由度基因）

首席评审官联合 4 位体验官明确划定以下**“AI 反模式红线”**，以下功能或设计**绝对不该做**：

1. **禁止常驻式悬浮 AI 聊天侧边栏 / 对话机器人**
   - *警示*：强行塞入占宽 320px 的常驻 Chat 面板会直接摧毁 Blocko 的画布空间利用率与“即开即记、即走”的工具属性，增加首屏渲染负担与视觉噪音。所有自然语言交互必须收拢在按需唤起的 `Cmd/Ctrl+K` 单行浮窗、桌面 `mini-widget` 或侧边栏内嵌折叠胶囊中。
2. **禁止 AI 自动静默改写或删除已确认日程（No Silent Auto-Reschedule）**
   - *警示*：跳过确认直接调整用户日程时间会破坏用户对时间块的绝对掌控感（高自由度底线），更可能引发底层 OS 硬件闹钟（Android `RTC_WAKEUP` / iOS 64 槽位）误报或漏报。任何 AI 排程、冲突整理、目标拆解与画布排版**必须经过“Ghost 幽灵预览 + 显式确认 + 一键 `Undo`”**。
3. **禁止 AI 生成可执行 JS / 动态脚本注入皮肤包**
   - *警示*：绝不可为了追求花哨效果而放开 AI 生成 `<script>`、事件处理器（`onload`/`onclick`）、SMIL 动画或外部资源 `url()`。必须 100% 强制经过 [scanner.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/skin/sandbox/scanner.ts) 与 [cssValidator.ts](file:///d:/Dev/Project/AI/Blocko/packages/core/src/skin/sandbox/cssValidator.ts) 沙盒验签，守住“0 动态代码执行”安全铁律。
4. **禁止将重型 AI 模型权重或前端向量数据库硬打包进主安装包**
   - *警示*：将几十至数百 MB 的 ONNX/WebLLM 权重直接内置进安装包会瞬间击穿 PRD §4.3“Web 离线包 $<8\text{MB}$、Tauri 桌面端 $<15\text{MB}$、冷启动 $\le 120\text{ms}$”的生死红线。端侧模型必须走“外挂本地服务（Ollama）/ 系统原生能力（Windows OCR、Android SpeechRecognizer）/ 用户按需可选下载缓存”。
5. **禁止侵入式“说教型”弹窗与无视 PRD 阶段边界的 UGC 社区**
   - *警示*：不可在用户高负荷或习惯断签时弹出模态说教警告（只能用微弱色点或皮肤饱和度降噪等环境光提示）；同时尊重 PRD §1.3 商业化边界，一期不开放无审核的开放式第三方皮肤分享社区，避免冲击官方精品 DLC 生态与安全签名体系。
6. **禁止用 AI 掩盖基础工程缺陷**
   - *警示*：未修复跨天截断、年视图 RRULE 不一致、侧边栏按钮无响应及 GDPR 假擦除之前，强行上线 AI 排程与 AI 复盘只会放大错误结果、透支用户信任。**“修通基础链路 + 确定性本地计算先行 + AI 轻量点睛”**是 Blocko 唯一正确的演进路径。
