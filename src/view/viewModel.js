import { resolveMetrics } from '../app/settings.js';
import { todayDay } from '../domain/calendar.js';
import { findPhase, findTask } from '../domain/chart.js';
import { scheduleChart } from '../domain/schedule.js';
import { buildRows } from './timeline/rowLayout.js';
import { createTimeScale } from './timeline/timeScale.js';

const selectedTaskIdsOf = (chart, selection) =>
  new Set(
    selection?.kind === 'tasks'
      ? selection.ids.filter((taskId) => findTask(chart, taskId))
      : [],
  );

export const buildViewModel = (state) => {
  const schedule = scheduleChart(state.chart);
  const metrics = resolveMetrics(state.settings, state.shellClass, state.rowScale);
  const today = todayDay();
  const selectedTaskIds = selectedTaskIdsOf(state.chart, state.selection);
  return Object.freeze({
    chart: state.chart,
    schedule,
    metrics,
    settings: state.settings,
    settingsOpen: state.settingsOpen,
    printOpen: state.printOpen,
    rows: buildRows(state.chart, state.collapsedIds, metrics.rowHeight),
    scale: createTimeScale({
      projectStart: Math.min(schedule.projectStart, today) - state.timelineExtent.before,
      projectEnd: Math.max(schedule.projectEnd, today) + state.timelineExtent.after,
      zoomId: state.zoomId,
      pixelsPerDay: state.columnSizes.pixelsPerDay[state.zoomId] ?? null,
    }),
    today,
    selection: state.selection,
    clipboard: state.clipboard,
    selectedTaskIds,
    selectedTask: selectedTaskIds.size === 1 ? findTask(state.chart, [...selectedTaskIds][0]) : null,
    selectedTasks:
      selectedTaskIds.size > 1 ? state.chart.tasks.filter((task) => selectedTaskIds.has(task.id)) : [],
    selectedPhase:
      state.selection?.kind === 'phase' ? (findPhase(state.chart, state.selection.id) ?? null) : null,
    columnSizes: state.columnSizes,
    collapsedIds: state.collapsedIds,
    recentTaskId: state.recentTaskId,
    zoomId: state.zoomId,
    showCritical: state.showCritical,
    showNames: state.showNames,
    showGrid: state.showGrid,
    rowScale: state.rowScale,
    emptyRows: state.timelineExtent.below,
    mobilePane: state.mobilePane,
    collapsedPanels: state.collapsedPanels,
    shellClass: state.shellClass,
    chartDetailsOpen: state.chartDetailsOpen,
    document: state.document,
    library: state.library,
    history: state.history,
    notices: state.notices,
  });
};
