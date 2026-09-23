# 产品需求文档 (PRD)：轻量级高自由度模块化日历应用 - 时块 (Blocko)

> **文档版本**：v3.1 (全平台多维合规深度闭环版)  
> **文档状态**：已完成多维度专业评审并修订 / 研发与测试基准版本  
> **核心定位**：极致轻量秒开、高自由度画布排版、本地优先（Local-First）、零耗电系统硬件委托通知、官方精选 DLC 静态皮肤生态（暂不开放用户自制与工坊）。

---

## 1. 业务价值与目标对齐（Why & What）

### 1.1 痛点分析与需求真实性
- **传统日历核心痛点**：
  1. *格式死板、千篇一律*：传统日历（系统日历、Google Calendar 等）采用僵化网格，无法自由摆放装饰元素、待办便签或手账贴纸，缺乏情感寄托与个性化表达。
  2. *重型套件臃肿卡顿*：市面手账类/效率类日历应用（如 Notion、各种重型手账 App）普遍体积超 100MB、冷启动 2~4 秒以上，强依赖云端拉取，失去日历“即开即记、即走”的工具属性。
  3. *后台耗电与漏通知*：移动端常驻后台导致电量消耗剧烈，而在被国内魔改安卓或 iOS 系统节电策略查杀后，极易漏发致命提醒。
- **目标用户群与典型场景**：
  1. *Z 世代与手账/二次元爱好者*：需要高颜值、桌面陪伴挂件（Rive 动效宠物）、可换肤、能将日历装饰成专属虚拟书桌。
  2. *追求极致性能的效率极客/学生/白领*：要求冷启动 $\le 120\text{ms}$、秒级添加日程、快捷键操作、离线可用、无广告打扰。
  3. *跨平台多设备办公人群*：在 Windows/macOS 桌面即开微型窗口常驻，手机端零耗电准时提醒。

### 1.2 业务目标与量化指标（OKRs & North Star Metric）
- **北极星指标**：**D30 活跃日程记录留存率（30-Day Active Retention）**
- **业务核心量化目标（上线 6 个月内）**：
  1. *留存表现*：D1 留存率 $\ge 60\%$，D7 留存率 $\ge 38\%$，D30 留存率 $\ge 22\%$（显著优于行业平均的 12%）。
  2. *性能门槛*：应用冷启动时延 P95 $\le 120\text{ms}$，首屏交互耗时 (TTI) $\le 200\text{ms}$。
  3. *商业化与活跃*：DLC 官方精品皮肤浏览到购买/使用转化率 $\ge 6.5\%$，用户月度主题装配活跃度 $\ge 35\%$。
  4. *通知履约率*：全平台日程本地提醒到达率与准时率达 $99.99\%$（零漏提醒）。

### 1.3 版本边界与功能优先级划分（P0 / P1 / P2）

| 优先级 | 功能模块 | 纳入范围定义（MVP 边界收敛） | 排除说明（严禁过度设计） |
| :--- | :--- | :--- | :--- |
| **P0 (MVP 核心)** | **Headless 核心计算** | 公历/高精度农历（1900-2100）、二十四节气、法定节假日调休标记、RRULE 基础重复规则（日/周/月/年/间隔）、本地 SQLite 存储。 | 暂不接入复杂企业协作会议调度、多时区实时会议协调。 |
| **P0 (MVP 核心)** | **统一双模画布与全周期视图** | **整套界面全部显示均基于双模自由排版画布系统承载**，严格遵循 [CANVAS_ENGINE_SPEC.md](file:///d:/Dev/Project/AI/Blocko/CANVAS_ENGINE_SPEC.md) 画布承载规范（48/96 列 Flow 网格 + 绝对坐标 Free 画布 + 极坐标/动态拓扑视口）：所有日/周/月/年视图均作为画布微件图块组织运行；皮肤包享有绝对布局自由度，可随意定义视图结构与微件排列；支持便签、日历块、待办、贴纸无缝排版。 | 暂不支持 3D 空间拖拽与无限画布（Infinite Canvas）。 |
| **P0 (MVP 核心)** | **零后台调度通知引擎** | Windows/macOS 系统原生托盘与原生调度，Android RTC 硬件唤醒，iOS 64 条滑动窗口本地注册。 | 不自建云端长连接推送通道（Push Service），纯本地优先。 |
| **P1 (增长与变现)** | **官方精品 DLC 换肤** | 严格遵循 [SKIN_PROTOCOL_SPEC.md](file:///d:/Dev/Project/AI/Blocko/SKIN_PROTOCOL_SPEC.md)（分层时空拓扑与槽位驱动皮肤协议）：`.skin` 静态压缩包热加载、0 动态代码执行、Design Tokens 动态映射、原子语义零件（`part-*`）重排与多态预览卡片、官方精选商店浏览与下载、基础付费购买与解密校验。 | **明确暂不开放用户自制皮肤与工坊（Theme Studio）**；所有上线皮肤均由官方美术团队打包签名提供；严禁第三方动态 JS 代码注入。 |
| **P1 (平台拓展)** | **多年视图与多端适配** | 10年/人生进度卡片；Android / iOS 原生应用包上架发布。 | 移动端初期暂不包含复杂多层嵌套公式组件。 |
| **P2 (生态延展)** | **云备份与小组件进阶** | 端到端加密（E2EE）WebDAV/iCloud/Google Drive 日程同步；iOS WidgetKit / Android AppWidget 交互微件。 | 严格延后至商业化流水稳定后迭代。 |

---

## 2. 功能逻辑与业务闭环（Logic & Flows）

### 2.1 主流程闭环（从创建到履约）
```
[ 用户在画布/视图点击新建 ] ──> [ 弹出快捷新建弹窗 (输入标题/时间/重复/提醒) ]
                                            │
                                            ▼
                               [ 本地 SQLite 事务写入 ]
                                            │
               ┌────────────────────────────┴────────────────────────────┐
               ▼                                                         ▼
[ 触发 Headless Core 计算触发时间序列 ]                      [ 画布与日历视图局部增量重绘 ]
               │
               ▼
[ 分发至 OS 硬件/原生计划任务注册 (零耗电) ]
               │
               ▼
[ 触发时刻：OS 纳秒级唤醒 / 弹出横幅通知 ] ──> [ 点击通知进入应用：高亮定位该日程 ]
```

### 2.2 状态机规范（互斥与完备性）

#### 1. 日程任务生命周期状态机
- **状态集合**：`TENTATIVE` (待定) $\rightarrow$ `CONFIRMED` (已确认/生效) $\rightarrow$ `COMPLETED` (已完成) / `CANCELLED` (已取消) / `DISCARDED` (已废弃删除)。
- **流转约束**：
  - `CONFIRMED` 状态下才可向 OS 底层注册系统提醒。
  - 转入 `COMPLETED` 或 `CANCELLED` 时，必须原子性同步注销 OS 对应的定时提醒槽位。
  - 删除操作进入回收站（软删除 `is_deleted = 1`），30 天后物理擦除；彻底删除前可一键恢复并重新激活提醒。

#### 2. DLC 皮肤包加载与生命周期状态机
- **协议标准**：严格遵循 [SKIN_PROTOCOL_SPEC.md](file:///d:/Dev/Project/AI/Blocko/SKIN_PROTOCOL_SPEC.md)（时块皮肤协议与渲染引擎规范 v4.6）。
- **状态集合**：`REMOTE_CATALOG` (线上展示) $\rightarrow$ `DOWNLOADING` (下载中) $\rightarrow$ `VERIFYING` (SHA256与签名校验) $\rightarrow$ `UNPACKING` (沙盒解压) $\rightarrow$ `READY` (就绪可用) $\rightarrow$ `APPLIED` (已装配当前) / `ERROR_FALLBACK` (异常回滚)。
- **容灾流转**：任何解压损坏、JSON 校验不通过或缺少必选 Token 时，状态立刻转入 `ERROR_FALLBACK`，原子恢复至系统内置默认主题（Default Safe Skin），并上报错误码。

### 2.3 分支与异常场景全覆盖
1. **弱网与断网兜底**：
   - 核心日程创建、编辑、查看、提醒为 **100% 离线可用**，无需依赖任何 API 服务。
   - DLC 商店在断网时展示本地缓存目录与“网络已断开，仅可使用本地已下载皮肤”醒目 Toast，重试机制采用指数退避（Exponential Backoff）。
2. **极限输入与边界控制**：
   - *字符超长*：日程标题上限 100 字符，备注上限 2000 字符。超出时前端输入框实时字数统计拦截，粘贴超长文本自动截断并 Toast 提示。
   - *特殊字符与防注入*：全面过滤 XSS 危险脚本，SQL 采用参数化绑定（Prepared Statements），禁止任何拼接。
   - *空状态（Empty State）*：日程列表无数据时，展示高颜值插画、文案“今天没有日程，放空一下或者添加一个新计划吧”及全局快捷建日程引导按钮。
   - *防重复点击*：所有提交、购买、换肤按钮均内置防抖（Debounce 500ms）及提交中全局遮罩，避免并发脏数据。
3. **用户权限与越权处理**：
   - 移动端首次启动或新建日程提醒时，优雅触发自定义系统权限解释弹窗（Rationale Dialog），若用户拒绝系统通知权限，UI 提供醒目的“通知已关闭，可能导致漏提醒”黄色警告条，并提供一键跳转系统设置指引。

---

## 3. 用户体验与交互设计（UX & UI）

### 3.0 核心设计基石：全应用基于“双模自由排版画布系统”承载
- **协议与引擎依据**：
  - 画布架构严格遵循 [CANVAS_ENGINE_SPEC.md](file:///d:/Dev/Project/AI/Blocko/CANVAS_ENGINE_SPEC.md)（画布引擎与皮肤协议承载规范 v2.0）。
  - 皮肤生态严格遵循 [SKIN_PROTOCOL_SPEC.md](file:///d:/Dev/Project/AI/Blocko/SKIN_PROTOCOL_SPEC.md)（分层时空拓扑与槽位驱动皮肤协议 v4.6）。
- **全界面统一画布化（Everything is a Canvas Block）**：
  - 应用的**全部界面显示（包含日/周/月/年视图、日程详情、工具微件）均统一挂载并渲染在“双模自由排版画布系统”之上**。
  - 画布引擎作为动态拓扑运行时宿主（Topology & Slot Runtime Host），将内核生成的归一化切片（`EventSlice`）与槽位上下文（`SlotContext`）投影至笛卡尔坐标或极坐标视口。
  - **赋能皮肤生态高自由度**：官方 DLC 皮肤包通过声明式清单 `manifest.json` 与 `skin.tokens.css` 零件重排，不仅能配置调色板 Tokens，更能自由定义不同图块组件在 Flow Grid（流式网格，48/96列）、Free Canvas（绝对坐标与磁吸）或 Radial Ring（极坐标环）中的排布形式、显示隐藏与尺寸，使换肤具备完全重构视图呈现的极致灵活性。

### 3.1 交互反馈与引导系统
- **操作即时反馈**：
  - 核心操作（创建、保存、拖拽吸附）响应时延 $\le 16\text{ms}$，操作成功触发轻量非阻塞 Toast（停留 2 秒，支持划走）。
  - 高风险破坏性操作（如“删除日程”、“清空并重置画布排版布局”）强制采用模态弹窗（Modal Dialog）进行二次确认，删除按钮采用警示红（`#FF4D4F`），且提供 5 秒内的“撤销（Undo）”浮条。
  - 列表与卡片异步加载时提供优雅的骨架屏（Skeleton Loading），严禁白屏等待。
- **草稿自动暂存与防呆**：
  - 新建/编辑复杂日程或在画布上进行排版布局调整时，输入与排版改动实时每 3 秒自动保存至本地缓存（Draft Store），意外关闭窗口或被杀后台后重新打开自动恢复草稿，彻底防止用户数据丢失。

### 3.2 多端响应式与深色模式（Dark Mode）规范
- **断点规范（Breakpoints）**：
  - 移动端竖屏（$< 600\text{px}$）：单列流布局，核心展示日/周/月视图，画布侧边栏自动收起为底部抽屉（Bottom Sheet）。
  - 平板/折叠屏（$600\text{px} \sim 1024\text{px}$）：双栏自适应布局，支持分屏多任务。
  - 桌面端（$\ge 1024\text{px}$）：支持多窗口自由缩放、微型置顶便签模式（Mini Floating Window，最小可收缩至 $320\times 480\text{px}$）。
- **深色模式与高对比度**：
  - 全套 Design Tokens 强制绑定深浅两套语义化变量（如 `--bg-canvas`, `--text-primary`, `--border-subtle`）。
  - 支持随系统自动切换或手动常驻锁定；皮肤包必须同时声明深浅模式配色的对应 Token，否则静态解析器自动拦截报错。

---

## 4. 技术与架构可行性（Engineering & Feasibility）

### 4.1 数据架构与版本平滑迁移（Migration Plan）
- **本地存储选型**：SQLite（采用 WAL 模式加速并发读写）+ MMKV（用于高频用户配置与瞬时布局状态）。
- **Schema 版本管理规范**：
  - 数据库引入 `PRAGMA user_version` 严格版本追踪。
  - 每次数据表迭代编写严格的升阶脚本（如 `v1_to_v2.sql`），并在单元测试中覆盖“跨多版本连续升级数据一致性”测试。
  - 数据库操作执行前自动备份原文件为 `.db.backup`，若迁移失败自动平滑回滚并告警。

### 4.2 零后台常驻系统通知技术实现细化（Zero-Background Engine）
```
                       [ 写入/更新日程数据 ]
                                 │
                                 ▼
                     [ 调度器统一处理 (Scheduler) ]
                                 │
         ┌───────────────────────┼───────────────────────┐
         ▼                       ▼                       ▼
   【Android 平台】         【iOS 平台】            【桌面系统】
1. RTC_WAKEUP 硬件闹钟   1. 提取未来14天内 60条  1. Tauri Rust 原生接入:
   设置精确时钟意图         注册本地 UNRequest     Win Task Scheduler /
2. 捕获系统时间变更/     2. 预留 4 个紧急动态槽位   macOS launchd 守护
   开机广播 (BOOT_COMPLETED)3. 每次启动重新滑动同步  2. 托盘轻量常驻 (内存 < 15MB)
   唤醒时重刷时钟列表
```
- **系统广播监听（保证时钟持久有效）**：
  - Android 注册接收 `ACTION_BOOT_COMPLETED`, `ACTION_TIME_CHANGED`, `ACTION_TIMEZONE_CHANGED`。在用户重启手机或调整时区时，自启动一个 3 秒的临时轻量 Receiver，全量重新计算一次硬件 RTC 闹钟列表，解决关机重启后闹钟失效的业界顽疾。

### 4.3 性能瓶颈与资源受控指标
- **首屏秒开优化**：启动阶段禁止执行任何跨网络请求，采用编译期预编译的虚拟 DOM/Canvas 指令直出；整体安装包体积严格控制在 Web 离线包 $< 8\text{MB}$，Tauri 桌面端安装包 $< 15\text{MB}$。
- **高频渲染优化**：日历月视图连线与跨天长条采用 Canvas 离屏缓冲渲染（OffscreenCanvas），避免大批量创建 DOM 引起的重排重绘；画布组件拖拽使用 `transform: translate3d()` 硬件 GPU 加速。

---

## 5. 安全、合规与业务风控（Security & Compliance）

### 5.1 数据隐私与法规合规（GDPR / PIPA）
- **数据所有权归用户（Local-First）**：
  - 用户的日程、便签、备忘录等个人身份敏感信息（PII）默认 100% 仅保存在本地设备，无服务端同步，不收集任何用户行程画像。
  - 数据库敏感备注字段支持可选启用 SQLCipher AES-256 加密存储，密钥由用户系统级安全硬件（iOS Keychain / Android KeyStore / Windows DPAPI）生成和托管。
- **一键脱敏导出与彻底擦除**：
  - 严格遵守 GDPR 数据可移植性与被遗忘权，提供“一键导出标准 `.ics` / `.json`”功能与“一键物理擦除本地所有数据”功能。

### 5.2 DLC 皮肤静态包沙盒安全与风控
- **安全沙盒隔离（严禁动态代码执行）**：
  - 皮肤包为纯静态资源压缩包，严禁包含 `.js`, `.wasm`, `.html`, `.exe`, `.so` 等任何可执行文件。
  - 解压时强制执行目录穿透扫描，防范 Zip-Slip 漏洞（如检测到文件名包含 `../` 立即拒绝解压并销毁文件）。
- **签名校验与商业防刷**：
  - 官方商店下发的付费皮肤包附带 ECC 椭圆曲线数字签名（Signature），客户端加载前使用内置公钥进行完整性验签，防止非授权篡改。
  - DLC 购买接口部署于 Cloudflare / API 网关，实施单 IP / 单账号频次限流（Rate Limit：10次/分钟），关键防刷结合极验/Turnstile 人机验证码。

### 5.3 合规协议与授权引导
- 首次启动 App 时呈现《用户服务协议》与《隐私政策》明确弹窗，并提供“同意并继续”与“仅浏览退出”选项。明确列出通知权限的使用目的，并在应用内随时可查阅合规文本与开源组件声明。

---

## 6. 交付支持、测试与运维可测性（QA & Ops）

### 6.1 可测性与验收标准（Acceptance Criteria）
1. **农历与公历算法确定性输出**：
   - 编写自动化单元测试集，覆盖 1900–2100 年期间所有闰月（如闰四月）、二十四节气公历转换差值，断言与中国科学院紫金山天文台历书数据 $100\%$ 一致。
2. **跨时区与夏令时测试用例**：
   - 覆盖用户在跨越时区（如 UTC+8 飞往 UTC-5）以及欧美夏令时（DST）切换前后的日程时间计算，断言绝对时间戳与本地显示时间转换无偏差。
3. **通知履约压力测试**：
   - 模拟极端情况：连续新建 100 个同一分钟到期的日程提醒，断言通知中心无崩溃、无内存泄漏，并按照预定优先级正确展示。

### 6.2 全生命周期事件埋点规范
全链路采用匿名化设备指纹埋点，不包含任何日程文本内容：

| 事件编码 (Event ID) | 事件名称 | 触发时机 | 核心上报参数 |
| :--- | :--- | :--- | :--- |
| `app_launch` | 应用冷启动 | 进程创建且首屏渲染完毕 | `duration_ms` (启动耗时), `os`, `os_ver`, `app_ver` |
| `event_create` | 新建日程 | 用户点击确认新建日程 | `has_reminder` (是否提醒), `is_repeat` (是否重复), `view_mode` |
| `notification_fired` | 本地提醒触发 | 硬件闹钟/系统通知触发展示 | `delay_ms` (与预定时间误差毫秒数), `platform` |
| `skin_switch` | 皮肤装配 | 用户成功应用一款新皮肤 | `skin_id`, `is_official`, `cost_ms` (换肤耗时) |
| `crash_exception` | 异常崩溃 | 核心引擎发生未捕获异常 | `error_code`, `stack_trace` (脱敏堆栈) |

### 6.3 运维配置与紧急熔断（Feature Flags）
- 接入轻量级远程动态配置（如 Remote Config JSON），提供以下关键开关：
  1. `dlc_store_kill_switch`：当检测到支付通道或皮肤包存在严重安全漏洞时，一键从服务端置灰隐藏商店入口。
  2. `rrule_engine_fallback`：当复杂循环规则出现未知崩溃时，动态降级为基础单次重复计算逻辑。
  3. 文案与节假日调休配置热更新：国家法定节假日及调休安排支持从远程 CDN 拉取补丁包增量覆盖，无需发版应用商店。

---

## 7. 附录：核心接口与契约定义

### 7.1 日程数据结构定义（TypeScript / JSON Schema）
```typescript
export interface CalendarEvent {
  id: string;                         // UUID v4
  title: string;                      // 日程标题 (max 100 字符)
  notes?: string;                     // 备注 (max 2000 字符)
  start_timestamp: number;            // 开始时间戳 (毫秒, UTC)
  end_timestamp: number;              // 结束时间戳 (毫秒, UTC)
  is_all_day: boolean;                // 是否为全天日程
  rrule?: string;                     // iCalendar RFC 5545 重复规则 (可选)
  reminders: {
    minutes_before: number;           // 提前量 (分钟, 0 为准时)
    sound?: string;                   // 专属提示音标识
  }[];
  category_id: string;                // 分类/标签 ID
  status: 'TENTATIVE' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
  created_at: number;
  updated_at: number;
  is_deleted: number;                 // 0: 正常, 1: 软删除
}
```

### 7.2 皮肤包规范完整校验契约（Manifest Schema）
> 完整规范详见协议基准文档：[SKIN_PROTOCOL_SPEC.md](file:///d:/Dev/Project/AI/Blocko/SKIN_PROTOCOL_SPEC.md) (v4.6) 及 [CANVAS_ENGINE_SPEC.md](file:///d:/Dev/Project/AI/Blocko/CANVAS_ENGINE_SPEC.md) (v2.0)。

```json
{
  "$schema": "https://blocko.app/schemas/skin-manifest-v4.6.json",
  "bundle_id": "com.blocko.skin.cyber-ring",
  "version": "4.6.0",
  "min_engine_version": "3.1.0",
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
      "viewport": { "pannable": true, "zoomable": true },
      "preview": {
        "layout_archetype": "freeform_canvas",
        "interactive_preview": {
          "trigger": "hover_and_focus",
          "anchor_mode": "slice_relative",
          "teleport": false
        }
      }
    }
  }
}
```