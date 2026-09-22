---
name: vue-pinia-architecture
description: >-
  Vue 3 (Script Setup + TypeScript), Pinia modular store architecture, responsive
  infinite canvas/grid layout, and high-performance calendar rendering guidelines for Blocko.
  Use when designing or coding frontend UI components in `apps/web` or `apps/desktop/src`.
---

# Vue 3 + Pinia Architecture Skill (Blocko)

This skill governs the reactive frontend layer of Blocko across Web and Desktop.

---

## 1. Store Conventions (Pinia Setup Stores)

Prefer Setup Stores syntax for better composability and TypeScript inference:

```typescript
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { CalendarEvent, BlockNode } from '@blocko/core';

export const useCalendarStore = defineStore('calendar', () => {
  // State
  const events = ref<Map<string, CalendarEvent>>(new Map());
  const selectedDate = ref<Date>(new Date());
  const activeView = ref<'month' | 'week' | 'day' | 'canvas'>('month');

  // Getters
  const eventList = computed(() => Array.from(events.value.values()));
  const currentMonthEvents = computed(() => {
    // filter events by selectedDate month
    return eventList.value.filter(/* ... */);
  });

  // Actions
  function upsertEvent(event: CalendarEvent) {
    events.value.set(event.id, event);
  }

  function removeEvent(id: string) {
    events.value.delete(id);
  }

  return {
    events,
    selectedDate,
    activeView,
    eventList,
    currentMonthEvents,
    upsertEvent,
    removeEvent,
  };
});
```

---

## 2. Component Performance & Infinite Canvas

- **Virtualization**: Use virtual lists/grids (`vue-virtual-scroller` or custom virtual windowing) when rendering monthly/timeline views with hundreds of events.
- **Canvas / Freeform Mode**:
  - Keep canvas transformation state (zoom `scale`, pan `offsetX`, `offsetY`) decoupled from event business data.
  - Utilize CSS `transform: translate3d(...) scale(...)` with hardware acceleration for buttery smooth 60fps panning.
- **Scoped Style & Tokens**:
  - Always use CSS variables (`var(--bg-canvas)`, `var(--color-primary)`) to support Dark/Light theme switching seamlessly.
