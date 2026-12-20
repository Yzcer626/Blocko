<img src="apps/web/public/icons/icon-192.png" align="right" width="76" alt="时块应用图标">

# 时块 Blocko

时块是一款离线优先的跨端日历，提供 Web、Windows 桌面和 Android 客户端。你可以用周视图找出时间冲突，用月历查看农历和节气，也可以把一天的安排放到 24 小时罗盘上。

[下载安装包](https://github.com/Yzcer626/Blocko/releases/tag/v0.1.1) · [快速开始](#快速开始) · [实现与源码](#实现与源码)

访客可以直接创建、编辑和导出日程，也可以设置工作日、每周或每月重复。日程先保存在设备上，登录后可在设备间同步。

## 源码版更新

以下改进在 `main` 分支中，已发布的 v0.1.1 安装包不包含这些更新。

- Web 和移动端支持按教学周、单双周和节次排课，保存前可预览首末场。重复日程可单独调整场次，导出 ICS 时保留时区和例外。
- Android 将未来提醒批量交给系统调度，支持重启补位；Windows 支持从通知打开对应场次。实际送达仍取决于系统权限与省电设置。
- 自行部署时请先备份数据库并更新服务端，再更新客户端。新版通过 `POST /api/sync/reconcile` 与 `/api/sync/reconcile-series` 协调离线修改和冲突；旧服务没有这些接口。服务端首次启动自动补齐日程列和同步回执表，并保留旧同步接口。

## 同一份日程，三种布局

皮肤决定日期、时间刻度和日程卡片的排列方式。项目提供五套皮肤，切换时沿用同一份日程数据。

| 经典明亮 | 赛博霓虹 | 莫兰迪 | 复古手账 | 星轨罗盘 |
| :---: | :---: | :---: | :---: | :---: |
| ![经典明亮预览](packages/skins/src/builtin/default-light/preview.svg) | ![赛博霓虹预览](packages/skins/src/builtin/cyber-dark/preview.svg) | ![莫兰迪预览](packages/skins/src/builtin/morandi-nature/preview.svg) | ![复古手账预览](packages/skins/src/builtin/parchment-scrapbook/preview.svg) | ![星轨罗盘预览](packages/skins/src/builtin/astrolabe-compass/preview.svg) |
| 线性网格 | 线性网格 | 线性网格 | 自由画板 | 极坐标罗盘 |

- **线性网格**支持日、周、月、年四种视图。周视图中，三条及以上日程同时重叠时会层叠显示，点击卡片可展开当天的安排。
- **自由画板**将日期和日程放在可调整位置的画布上，支持平移、缩放和撤销。
- **星轨罗盘**在日视图中把 24 小时排成一圈。零点在正上方，时间沿顺时针方向推进，弧段表示日程占用的时段。

## 快速开始

[查看 v0.1.1 预览版和全部下载文件](https://github.com/Yzcer626/Blocko/releases/tag/v0.1.1)

Windows 和 Android 安装包已接入账号服务，安装后可直接登录。也可以先用访客模式体验，访客日程保存在当前设备上。升级、卸载或清理浏览器数据前，建议先导出备份。

| 平台 | 下载与安装 | 第一次使用 |
| --- | --- | --- |
| Windows 10 / 11（x64） | 下载 [Windows 安装程序](https://github.com/Yzcer626/Blocko/releases/download/v0.1.1/Blocko-0.1.1-windows-x64-setup.exe)，运行后按向导安装。需要 WebView2，预览版未做代码签名。 | 打开 Blocko，点击「新建日程」，输入标题后选择「保存日程」。关闭窗口后可从系统托盘重新打开，右键托盘图标可彻底退出。 |
| Android 7.0 及以上 | 在手机上下载并打开 [Android APK](https://github.com/Yzcer626/Blocko/releases/download/v0.1.1/Blocko-0.1.1-android-preview.apk)，按系统提示安装。预览版使用测试签名和独立包名。 | 打开「时块」，点「＋」输入标题和时间，点「完成」。如需日程提醒，可按提示授予通知权限。 |
| Web / PWA | 下载 [Web 静态包](https://github.com/Yzcer626/Blocko/releases/download/v0.1.1/Blocko-0.1.1-web-pwa.zip)，解压后按下方步骤启动。 | 在浏览器中打开日历。支持安装的浏览器还可以从地址栏或菜单选择「安装」。 |
| iPhone / iPad | 用 Safari 打开已部署的 HTTPS 网页，点「分享」→「添加到主屏幕」→「添加」。 | 从主屏幕图标进入 Web 版。当前版本未提供原生 IPA。 |

### 登录和同步

1. 在 Windows 或 Web 版点击「登录 / 注册」。在 Android 版点右上角头像，再点「登录」。
2. 选择「验证码快捷登录」，输入手机号并获取验证码。已有密码的账号也可以选择「密码登录」。
3. 登录后新建一条日程，在另一台设备上用同一账号登录，即可查看同步结果。

> 预览版当前使用 HTTP 连接账号服务，登录信息和日程传输未加密。建议仅使用测试账号和示例日程，避免使用其他网站的密码。访客模式无需登录。

### 启动 Web 静态包

在解压后包含 `index.html` 的目录打开终端。已安装 Python 3 时，运行下面的命令，在浏览器访问 [http://127.0.0.1:8080](http://127.0.0.1:8080)。

```sh
python -m http.server 8080 --bind 127.0.0.1
```

发布包在上述本地地址可直接连接账号服务。如果系统使用 `python3`，将命令中的 `python` 换成 `python3`。要在手机上安装 PWA，请将解压后的文件部署到手机能访问的 HTTPS 站点根目录，使 `/index.html`、`/sw.js` 和 `/manifest.webmanifest` 均可访问。通过 HTTPS 提供页面时，请同时配置同源的 `/api` 反向代理，或构建时指定 HTTPS 账号服务。

### 从源码运行各端

准备 Node.js 24、pnpm 11.21.0 和 Git。首次构建会生成各端依赖的共享包。

```sh
git clone https://github.com/Yzcer626/Blocko.git
cd Blocko
pnpm install --frozen-lockfile
pnpm run build
```

在仓库根目录选择要运行的端。多个进程同时运行时，请各开一个终端。端口被占用时，以终端输出的地址为准。

| 运行目标 | 命令 | 打开方式 |
| --- | --- | --- |
| Web | `pnpm --filter @blocko/web dev --host 127.0.0.1` | [浏览器访问 5173](http://127.0.0.1:5173) |
| Windows 界面预览 | `pnpm --filter @blocko/desktop-windows dev --host 127.0.0.1` | [浏览器访问 5174](http://127.0.0.1:5174)，托盘和窗口功能需运行桌面程序 |
| 移动端界面预览 | `pnpm --filter @blocko/mobile dev --host 127.0.0.1` | [浏览器访问 5175](http://127.0.0.1:5175)，切换到手机尺寸 |
| 账号与同步服务 | `pnpm --filter @blocko/server start` | 打开 [健康检查](http://127.0.0.1:3000/api/health)，确认 `status` 为 `ok` |

#### Windows 原生应用

在 Windows 上安装 Rust 稳定版（MSVC 工具链）、Visual Studio C++ 桌面开发工具、Windows SDK 和 WebView2。完成首次构建后，从仓库根目录运行以下命令。开发模式会自行启动端口 5174 上的界面预览，请先关闭单独运行的 Windows 预览进程。

```sh
cd apps/desktop-windows
npm exec --yes --package=@tauri-apps/cli@2.13.1 -- tauri dev
```

配置下方的账号服务地址后，在当前目录执行 `pnpm run bundle`。安装程序会生成在 `src-tauri/target/release/bundle/nsis/`。

#### Android 原生应用

先在下方配置账号服务地址并重新构建移动端。准备 JDK 21 和 Android SDK 36，配置 `JAVA_HOME` 与 `ANDROID_HOME`。完成首次构建后，从仓库根目录运行以下命令。

```sh
pnpm --filter @blocko/mobile exec cap sync android
cd apps/mobile/android
bash gradlew :app:assemblePreview
```

在 Windows PowerShell 中，最后一行用 `.\gradlew.bat :app:assemblePreview`。把生成的 `app/build/outputs/apk/preview/app-preview.apk` 传到手机即可安装。

#### 账号与同步服务

服务端首次启动会自动初始化 SQLite。启动服务后，再运行上表中任意一个界面预览，开发服务器会把 `/api` 请求转到端口 `3000`。未配置短信服务时，本地开发模式使用模拟短信。点击「获取验证码」后，可在登录窗口看到开发测试验证码并一键填入。

#### 自行打包时指定账号服务

公开安装包已配置服务地址。自己构建时，在目标客户端目录（`apps/desktop-windows`、`apps/mobile` 或 `apps/web`）创建 `.env.production.local`，将 `VITE_API_BASE_URL` 设置为自己的 HTTPS 服务根地址，不含 `/api` 或其他路径。随后在仓库根目录运行 `pnpm run build`，再执行上面的原生打包步骤。Windows 打包命令会自动允许 WebView 连接这个地址。

- **Web / PWA** 可以不设置地址，改为把同一站点的 `/api` 转发到服务端。HTTPS 页面不会直接请求 HTTP 接口。
- **GitHub Actions** 从仓库变量 `BLOCKO_API_BASE_URL` 读取公开的服务根地址。这个地址会进入客户端，不能附带密钥或访问令牌。
- **服务端** 线上运行时，在服务进程启动前设置 `NODE_ENV=production`、独立的 `BLOCKO_JWT_SECRET` 和 [短信服务环境变量](.env.example)。短信凭据和签名密钥仅由服务端读取。客户端只需要服务地址。

## 用三条日程试试 Web 版

首次打开 Web 版会生成三条当天的示例日程。可以依次试试以下操作。

| 试一试 | 可以看到什么 |
| --- | --- |
| 打开「日视图」 | 团队周会从 10:00 持续到 11:30，产品设计评审从 11:00 持续到 12:00。两张卡片并排显示，重叠半小时。 |
| 新建一条当天 11:10 至 11:25 的日程，切换到「周视图」 | 三条日程同时重叠。点击层叠卡片可展开查看，点击空白处收起。 |
| 新建一条当天 22:00 到次日 01:00 的日程 | 在网格日视图中，第一天显示两小时，第二天显示一小时。两段对应同一条日程。 |
| 在「皮肤商店」中下载并装配「星轨罗盘」，切换到「日视图」 | 同一天的安排沿环形刻度排布，正上方是零点，正下方是中午。 |
| 打开「数据备份」 | 可导出 iCalendar（`.ics`）文件或 JSON 备份。 |

## 实现与源码

项目使用原生 TypeScript、DOM API 和 CSS 构建界面。pnpm 工作区和 Turborepo 管理四个应用与四个共享包。

| 工程 | 职责 |
| --- | --- |
| [Web](apps/web) | Vite、PWA、IndexedDB 和浏览器通知 |
| [Windows](apps/desktop-windows) | Tauri 2、桌面窗口、托盘和快捷键 |
| [移动端](apps/mobile) | Capacitor 8、Android 工程、触控手势和日程编辑 |
| [服务端](apps/server) | Node.js、Hono 和 SQLite，提供账号、日程同步与皮肤接口 |
| [日历核心](packages/core) | 日程模型、重复规则、农历与节气、数据导出 |
| [共享界面](packages/ui) | 日历矩阵、重叠布局、画布和预览组件 |
| [皮肤包](packages/skins) | 五套皮肤的布局清单、样式变量和预览资源 |
| [平台接口](packages/pal) | 定义存储、通知和窗口等平台能力的公共接口 |

### 关键设计

#### 跨日与重复日程

视图先按当前日期展开重复规则，再计算每条日程与当天的交集。全天事项单独显示在时间轴上方。若日程恰好在午夜结束，最后一段截止于前一天的 24:00。[重复规则](packages/core/src/rrule/expander.ts) · [时间轴切分](apps/web/src/modules/calendar-views/shared.ts) · [边界用例](apps/web/tests/timeline_events.test.ts)

#### 重叠日程布局

先按开始时间排序，将时间连续重叠的日程分组。组内优先复用已结束日程所在的列，再根据所需列数计算卡片宽度。周视图在此基础上处理层叠与展开。[分栏算法](packages/ui/src/views/timelineLayout.ts) · [周视图布局](apps/web/src/modules/calendar-views/week-layout.ts)

#### 离线写入与同步

Web 端将日程写入 IndexedDB，兼容从旧版 localStorage 迁移数据。登录后，客户端合并短时间内的连续修改，再与服务端同步。服务端按更新时间合并同一条日程的多个版本。[事件存储](apps/web/src/modules/event-store.ts) · [同步调度](apps/web/src/modules/sync-manager.ts) · [服务端合并](apps/server/src/routes/sync.ts)

## 开发与验证

在仓库根目录运行以下命令。构建会生成共享包、各端前端资源和服务端产物。Windows 与 Android 原生安装包分别使用 Tauri 和 Android 工具链构建。

```sh
pnpm run build
pnpm run type-check
pnpm run test
```

当前版本包含 29 个测试文件、229 个 Vitest 用例，覆盖重复日程、跨日切分、重叠布局、皮肤切换、离线存储和账号同步。

自定义布局和皮肤的实现约定见 [画布引擎规范](CANVAS_ENGINE_SPEC.md) 和 [皮肤协议](SKIN_PROTOCOL_SPEC.md)。
