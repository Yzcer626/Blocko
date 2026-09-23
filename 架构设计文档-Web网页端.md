# 技术架构设计文档：网页端 (Web / PWA) - 时块 (Blocko)

> **文档版本**：v1.0  
> **面向平台**：现代浏览器 (Chrome 102+, Safari 16+, Edge, Firefox) & 离线 PWA (Progressive Web Apps)  
> **核心定位**：免安装极速秒开、离线可用（Local-First）、低内存占用、高交互流畅度的桌面/移动通用 Web 日历。

---

## 1. 架构总览与技术选型

### 1.1 技术选型矩阵
- **UI 框架**：Svelte 5（采用 Runes 响应式，无 Virtual DOM 开销，编译产物极小，冷启动优于 React/Vue）
- **核心逻辑**：TypeScript 5.x + WebAssembly (用于农历高精历法转换与 RRULE 复杂规则加速)
- **本地存储引擎**：**SQLite Wasm + OPFS (Origin Private File System)**，备用 IndexedDB（针对旧版浏览器降级）
- **画布排版引擎**：HTML5 Canvas 2D（用于月视图跨天长条与连线渲染）+ CSS Grid/Flexbox（常规网格流）
- **离线与通知机制**：Service Worker (Cache API) + Web Notifications API + Page Lifecycle API

### 1.2 架构分层图

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Web 视图与交互层 (Svelte 5)                      │
│   ┌─────────────────────┐  ┌─────────────────────┐  ┌────────────────┐ │
│   │   双模画布排版系统  │  │   全周期日历视图    │  │  DLC 皮肤装配  │ │
│   │ (48/96 Flow + 绝对) │  │  (周/月/年/多年)    │  │ (CSS Var 注入) │ │
│   └──────────┬──────────┘  └──────────┬──────────┘  └────────┬───────┘ │
└──────────────┼────────────────────────┼──────────────────────┼─────────┘
               ▼                        ▼                      ▼
┌────────────────────────────────────────────────────────────────────────┐
│                    Web 状态管理与适配器层 (PAL for Web)                 │
│  - WebNotificationAdapter: 权限探测、前台 Audio + 弹窗、SW 离线通知注册   │
│  - WebThemeSandbox: Zip 静态解压、Blob URL 映射、防穿透扫描             │
│  - WebWorker 调度总线: 农历历法推演、RRULE 序列计算在后台 Worker 执行    │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                 存储引擎层 (SQLite Wasm on OPFS)                       │
│  - @sqlite.org/sqlite-wasm 结合 Origin Private File System 同步写入    │
│  - WAL 模式模拟与定期 Flush、Schema 版本检测 (PRAGMA user_version)       │
│  - 离线降级方案：Dexie.js (IndexedDB 包装层)                           │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. 核心模块设计与端侧适配

### 2.1 本地优先存储（SQLite Wasm + OPFS）
1. **持久化与高吞吐**：
   - 采用官方 SQLite WebAssembly 构建，配合 `navigator.storage.getDirectory()` 提供的 OPFS 实现接近原生文件系统的读写性能。
   - 所有数据库事务运行于独立的专用 Worker（`db.worker.ts`），避免主线程 UI 掉帧（保证 60fps 拖拽体验）。
2. **浏览器兼容降级**：
   - 检查 `window.crossOriginIsolated` 与 OPFS 支持情况。若受限，无缝降级为基于 IndexedDB 的本地存储，业务层通过统一的 `IStorageDriver` 接口调用，无感知切换。

### 2.2 离线 PWA 与通知机制（Web Notification 特性处理）
1. **Service Worker 缓存策略**：
   - App Shell（HTML/JS/CSS/WASM）采用 `CacheFirst`，实现完全离线秒开（冷启动 $\le 100\text{ms}$）。
   - 皮肤静态包与字体资源采用 `StaleWhileRevalidate`。
2. **通知履约与浏览器限制妥协方案**：
   - **前台运行中**：使用 Web Audio API 播放提示音，并在应用内渲染轻量非阻塞 Toast / 横幅。
   - **后台/最小化状态**：通过 `Notification.requestPermission()` 注册系统横幅通知。
   - **浏览器关闭限制与兜底策略**：由于 Web 环境无法原生实现类似手机的 RTC 硬件级唤醒，架构上在用户首次开启提醒时明确提示：“网页版在标签页关闭后无法主动唤醒，建议安装桌面端/移动端或将此页面常驻后台/安装为 PWA”。

### 2.3 官方 DLC 皮肤包在 Web 端的沙盒解压与装配
1. **Zip-Slip 防范与静态校验**：
   - 使用 Web-friendly 的流式解压库（如 `fflate`）在内存中解析 `.skin` 文件。
   - 严禁包含 `.html`, `.js`, `.wasm` 等可执行脚本，路径中带有 `../` 的条目直接拦截。
2. **内存 Blob URL 映射**：
   - 提取图片贴纸与字体为 `URL.createObjectURL(blob)`，并在组件卸载时及时执行 `URL.revokeObjectURL()`，防止内存泄漏。
3. **Design Tokens 动态注入**：
   - 解析 `manifest.json` 中的颜色键值，通过 `document.documentElement.style.setProperty()` 动态挂载 CSS 变量。

---

## 3. 性能优化与安全策略

### 3.1 性能与渲染优化
- **Canvas 离屏渲染**：月视图连线与跨天长条采用 `OffscreenCanvas` 进行离屏缓冲，主线程仅做位图绘制。
- **打包体积控制**：严格控制第三方依赖，避免引入大型图表库或臃肿工具包，生产构建经 Brotli 压缩后总体积控制在 $< 4\text{MB}$。

### 3.2 Web 客户端安全
- **CSP (Content Security Policy)** 强制限制：
  ```http
  default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:;
  ```
- 严格禁止外链动态脚本加载，确保 DLC 皮肤即使被恶意替换也无法在用户端执行跨站脚本（XSS）。

---

## 4. Web 网页端源码与工程目录结构

```text
apps/web/
├── public/
│   ├── favicon.ico
│   ├── manifest.webmanifest         # PWA 安装清单配置
│   ├── sw.js                        # Service Worker 离线缓存与消息拦截
│   └── wasm/
│       └── sqlite3.wasm             # 官方 SQLite3 Wasm 构建产物
├── src/
│   ├── main.ts                      # 网页端纯组装式轻量主入口 (<250行，仅承担装配/DOM挂载/快捷键)
│   ├── style.css                    # 独立提取的 Web 全局视觉样式 (深浅色变量/视图排版/卡片)
│   ├── adapters/                    # Web 平台抽象适配器实现 (PAL Implementations)
│   │   ├── web-storage.adapter.ts   # SQLite Wasm on OPFS 存储驱动 (含 IndexedDB 降级)
│   │   ├── web-notification.adapter.ts # Web Notification API 授权与本地横幅弹窗
│   │   ├── web-theme-sandbox.ts     # 基于 fflate 的 Zip 安全流式解压与 Blob URL 映射
│   │   ├── web-window.adapter.ts    # 浏览器全屏、Tab 标签页标题动态更新
│   │   └── builtin-skins.ts         # 内置官方 DLC 主题预设定义
│   ├── modules/                     # [高内聚单一职责功能模块]
│   │   ├── template.ts              # Web 主骨架结构模板 (Header/多视图容器/侧边抽屉/弹窗)
│   │   ├── event-store.ts           # 本地持久化存取、Schema 校验修复与种子生成
│   │   ├── calendar-state.ts        # 运行时应用状态 (CalendarAppContext) 与纯日期/分类色工具
│   │   ├── calendar-views.ts        # 日/周/月/年多矩阵渲染管线与 Handlers 解耦回调
│   │   ├── event-modal.ts           # 新建/编辑/删除日程表单与提醒调度控制器
│   │   ├── skin-settings.ts         # DLC 皮肤装配中心与 GDPR 数据主权导出/物理粉碎
│   │   └── services.ts              # PAL 通知与窗口单例服务注册
│   └── workers/
│       ├── db.worker.ts             # 专用 SQLite OPFS 读写 Worker (隔离主线程)
│       └── calendar-calc.worker.ts  # 复杂节假日与 RRULE 多年序列离线计算 Worker
├── index.html                       # 单页应用 HTML 入口
├── vite.config.ts                   # Vite 打包配置 (含 COOP/COEP Header 配置支持 OPFS)
├── tsconfig.json
└── package.json
```

### 4.1 高内聚低耦合解耦准则
- **入口纯粹化**：`main.ts` 严禁超过 300 行，禁止出现大段内联 CSS、复杂 DOM 拼接及数据库操作。
- **模块独立演进**：视图管线 (`calendar-views.ts`) 纯函数式接收 `CalendarAppContext` 并通过 `Handlers` 反馈用户交互；数据仓储 (`event-store.ts`) 专注落盘与完整性校验。
