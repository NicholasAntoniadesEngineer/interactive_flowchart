import { resolveMetrics, DEFAULT_SETTINGS } from '../src/app/settings.js';
import { ROW_SCALE_DEFAULT } from '../src/app/rowScale.js';
import { scheduleChart } from '../src/domain/schedule.js';
import { barMetrics } from '../src/view/timeline/barGeometry.js';
import { buildRows } from '../src/view/timeline/rowLayout.js';
import { createTimeScale } from '../src/view/timeline/timeScale.js';

export const timelineContext = (chart, { zoomId = 'week', collapsed = new Set(), showCritical = true } = {}) => {
  const metrics = resolveMetrics(DEFAULT_SETTINGS, null, ROW_SCALE_DEFAULT);
  const schedule = scheduleChart(chart);
  return {
    chart,
    metrics,
    schedule,
    showCritical,
    sizes: barMetrics(metrics.rowHeight),
    rows: buildRows(chart, collapsed, metrics.rowHeight),
    scale: createTimeScale({ projectStart: schedule.projectStart, projectEnd: schedule.projectEnd, zoomId }),
  };
};
