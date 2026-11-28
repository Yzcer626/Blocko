import { CalendarEvent } from '@blocko/core';
import { CalendarAppContext, CalendarViewType } from '../calendar-state';
import {
  updatePeriodLabel,
  renderMonthView,
  renderWeekView,
  renderDayView,
  renderYearView,
  renderSidebarDetails,
  isRadialRingSkin,
  MobileViewHandlers
} from '../calendar-views';
import { resolveViewTopology, syncTopologyAttributes } from '../skin-settings';
import { MobileModalController } from '../event-modal';
import { updateTodayBtnVisibility } from './navigation';
import { MonthCollapseController } from './month-collapse';

export function isNonLinearMonthSkin(state: CalendarAppContext): boolean {
  return isRadialRingSkin(state) || resolveViewTopology(state.activeSkinManifest, 'month') !== 'linear_grid';
}

export function createMobileViewHandlers(
  state: CalendarAppContext,
  getEventModal: () => MobileModalController | null,
  onRefreshView: () => void
): MobileViewHandlers {
  const handlers: MobileViewHandlers = {
    onSelectDate: (dateKey: string, y: number, m: number, d: number) => {
      state.selectedDateKey = dateKey;
      // 在月视图中，当前所显示的月份（currentYear / currentMonth）必须严格保持不变，
      // 确保“上一月/下一月”切换与行数计算均以当前所显示的月份为准。
      if (state.currentView !== 'month') {
        state.currentYear = y;
        state.currentMonth = m;
        state.currentDay = d;
      }
      renderSidebarDetails(state, handlers);
      updateTodayBtnVisibility(state);
    },
    onOpenCreateModal: (dateKey: string, minute?: number) => {
      getEventModal()?.openForDate(dateKey, minute);
    },
    onOpenEditModal: (evt: CalendarEvent) => {
      getEventModal()?.openForEdit(evt);
    },
    onRefreshView
  };
  return handlers;
}

export function renderActiveView(
  state: CalendarAppContext,
  handlers: MobileViewHandlers,
  collapseCtrl: MonthCollapseController
): void {
  updatePeriodLabel(state);
  syncTopologyAttributes(state);
  updateTodayBtnVisibility(state);

  document.querySelectorAll('.m-view-container').forEach((el) => el.classList.remove('active'));
  document.querySelectorAll('.m-view-tab').forEach((btn) => btn.classList.remove('active'));

  document.getElementById(`m-tab-${state.currentView}`)?.classList.add('active');
  document.getElementById(`m-view-container-${state.currentView}`)?.classList.add('active');

  // Update bottom-left FAB view badge
  const fabBadge = document.getElementById('m-fab-current-view');
  if (fabBadge) {
    const viewMap: Record<CalendarViewType, string> = {
      day: '日',
      week: '周',
      month: '月',
      year: '年'
    };
    fabBadge.textContent = viewMap[state.currentView] || '月';
  }

  const collapseProgress = collapseCtrl.getProgress();
  if (state.currentView === 'month') {
    const nonLinear = isNonLinearMonthSkin(state);
    renderMonthView(state, handlers, !nonLinear && collapseProgress > 0.5);
    if (collapseProgress > 0.05 && !nonLinear) {
      collapseCtrl.renderMonthCollapse(collapseProgress);
    }
  } else if (state.currentView === 'week') {
    renderWeekView(state, handlers);
  } else if (state.currentView === 'day') {
    renderDayView(state, handlers);
  } else if (state.currentView === 'year') {
    renderYearView(state, handlers);
  }

  renderSidebarDetails(state, handlers);
}
