---
trigger: glob
description: packages/core 无界面核心计算引擎开发规则
globs: "packages/core/**"
---

# 01 - 核心无界面计算引擎规则 (Headless Core Guidelines)

## 1. 作用范围
本规则严格适用于 `packages/core/**` 目录下的所有文件。

## 2. 核心架构约束 (Core Architecture Constraints)
1. **零宿主依赖 (Zero Host Dependency)**：
   - 严禁引入任何浏览器或 DOM API（如 `window`, `document`, `navigator`, `localStorage`, `IndexedDB`）。
   - 严禁引入任何 Native / Tauri / Capacitor / Node 原生模块。
   - 所有模块必须是 100% 可移植的纯 TypeScript 代码，可同时在 Node.js, Web Worker, Deno, QuickJS, Capacitor Webview, Tauri 中运行。
2. **零大型冗余库 (Zero Heavyweight Libraries)**：
   - 严禁引入 Moment.js 等大型时间库，推荐使用轻量级时间工具或原生 `Date` / 精确时间戳推算。
   - 农历与节气必须采用高精度查表推算法（1900-2100 年），算法需内聚。

## 3. 算法与模型规范
1. **日历与节气算法 (`src/calendar/`)**：
   - 必须支持：公历转农历、农历转公历、二十四节气精确到分秒、干支纪年/纪月/纪日、生肖、法定节假日与调休补班状态。
   - 必须经过严格的边界测试（如闰月、除夕无三十、年份边界 1900/2100）。
2. **RFC 5545 RRULE 重复推演器 (`src/rrule/`)**：
   - 必须遵循 RFC 5545 规范（支持 DAILY, WEEKLY, MONTHLY, YEARLY, INTERVAL, BYDAY, BYMONTH, UNTIL, COUNT, EXDATE）。
   - 推演函数必须是纯函数：`expandRecurringEvents(event, rangeStart, rangeEnd): CalendarEvent[]`，支持未来时间序列有限展开，禁止无限递归死循环。
3. **画布排版计算 (`src/layout/`)**：
   - 纯数学计算：48/96 Flow 网格坐标换算、自由画布绝对坐标吸附（Magnet Snapping）、碰撞重叠检测算法。严禁触碰任何 Canvas 绘制上下文。
4. **模型与数据校验 (`src/models/`)**：
   - 所有核心实体（`CalendarEvent`, `Category`, `SkinManifest`）必须提供严格的 TypeScript 类型与运行时 Schema 校验（如基于 Zod）。
   - 统一时间标准：所有实体内部存储的绝对时间戳必须为 UTC 毫秒数值 (`number`)。