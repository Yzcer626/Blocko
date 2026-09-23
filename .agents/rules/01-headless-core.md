---
globs: "packages/core/**"
---

# 01 - 核心无界面计算引擎规则 (Headless Core)

## 1. 架构约束
1. **零宿主依赖**：严禁引用 DOM/浏览器 API（`window`, `document`, `localStorage` 等）及 Native/Node 独有模块；100% 纯 TS 逻辑。
2. **零大型依赖**：严禁 Moment.js 等庞大库，农历与节气必须采用内聚的高精度查表推算法（1900-2100 年）。

## 2. 模块规范
- **日历与节气 (`src/calendar/`)**：公农历双向转换、二十四节气分秒级、干支生肖、法定节假日调休补班。严防闰月/除夕边界情况。
- **RFC 5545 RRULE (`src/rrule/`)**：遵循 RFC 5545。展开函数 `expandRecurringEvents(event, start, end): CalendarEvent[]` 必须为纯函数，有限展开防死循环。
- **画布排版计算 (`src/layout/`)**：48/96 Flow 坐标推算、自由画布磁吸 (Magnet Snapping) 与碰撞检测。纯数学计算，严禁触碰 Canvas Context。
- **模型与校验 (`src/models/`)**：实体提供严格 TS 类型与运行时 Schema 校验；内部时间戳统一为 UTC 毫秒数值 (`number`)。