<img src="apps/web/public/icons/icon-192.png" align="right" width="76" alt="时块应用图标">

# 时块 Blocko

时块是一款离线优先的跨端日历，提供 Web、Windows 桌面和 Android 客户端。你可以用周视图找出时间冲突，用月历查看农历和节气，也可以把一天的安排放到 24 小时罗盘上。

访客可以直接创建、编辑和导出日程，也可以设置工作日、每周或每月重复。日程先保存在设备上，登录后可在设备间同步。

## 同一份日程，三种布局

皮肤决定日期、时间刻度和日程卡片的排列方式。项目提供五套皮肤，切换时沿用同一份日程数据。

| 经典明亮 | 赛博霓虹 | 莫兰迪 | 复古手账 | 星轨罗盘 |
| :---: | :---: | :---: | :---: | :---: |
| ![经典明亮预览](packages/skins/src/builtin/default-light/preview.svg) | ![赛博霓虹预览](packages/skins/src/builtin/cyber-dark/preview.svg) | ![莫兰迪预览](packages/skins/src/builtin/morandi-nature/preview.svg) | ![复古手账预览](packages/skins/src/builtin/parchment-scrapbook/preview.svg) | ![星轨罗盘预览](packages/skins/src/builtin/astrolabe-compass/preview.svg) |
| 线性网格 | 线性网格 | 线性网格 | 自由画板 | 极坐标罗盘 |

- **线性网格**支持日、周、月、年四种视图。周视图中，三条及以上日程同时重叠时会层叠显示，点击卡片可展开当天的安排。
- **自由画板**将日期和日程放在可调整位置的画布上，支持平移、缩放和撤销。
- **星轨罗盘**在日视图中把 24 小时排成一圈。零点在正上方，时间沿顺时针方向推进，弧段表示日程占用的时段。

## 快速体验 Web 版

以下步骤在 Node.js 24 和 pnpm 11.21.0 下验证通过。首次构建会生成各客户端依赖的共享包。

```sh
git clone https://github.com/Yzcer626/Blocko.git
cd Blocko
pnpm install --frozen-lockfile
pnpm run build
pnpm --filter @blocko/web dev --host 127.0.0.1
```

打开终端中 Vite 输出的地址。首次进入会生成三条当天的示例日程，使用访客模式即可体验下面的操作。

| 试一试 | 可以看到什么 |
| --- | --- |
| 打开「日视图」 | 团队周会从 10:00 持续到 11:30，产品设计评审从 11:00 持续到 12:00。两张卡片并排显示，重叠半小时。 |
| 新建一条当天 11:10 至 11:25 的日程，切换到「周视图」 | 三条日程同时重叠。点击层叠卡片可展开查看，点击空白处收起。 |
| 新建一条当天 22:00 到次日 01:00 的日程 | 在网格日视图中，第一天显示两小时，第二天显示一小时。两段对应同一条日程。 |
| 在「皮肤商店」中下载并装配「星轨罗盘」，切换到「日视图」 | 同一天的安排沿环形刻度排布，正上方是零点，正下方是中午。 |
| 打开「数据备份」 | 可导出 iCalendar（`.ics`）文件或 JSON 备份。 |

### 启用账号与同步

完成上面的构建后，在仓库根目录另开一个终端，启动 Hono 服务。

```sh
pnpm --filter @blocko/server start
```

服务默认监听端口 `3000`，首次运行会自动初始化 SQLite。Web 开发服务器会转发 `/api` 请求。登录后，修改日程或恢复网络连接都会触发同步。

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

当前版本包含 28 个测试文件、224 个 Vitest 用例，覆盖重复日程、跨日切分、重叠布局、皮肤切换、离线存储和账号同步。

自定义布局和皮肤的实现约定见 [画布引擎规范](CANVAS_ENGINE_SPEC.md) 和 [皮肤协议](SKIN_PROTOCOL_SPEC.md)。
