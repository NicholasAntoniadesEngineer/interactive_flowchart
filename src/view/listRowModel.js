import { PROGRESS_MAX, tasksInPhase } from '../domain/chart.js';
import { indexTasks } from '../domain/hierarchy.js';
import { formatCount, formatShortDays, formatSpanDates, joinSummary } from './format.js';

export const CARD_LAYOUT = 'card';
export const LINE_LAYOUT = 'line';

const LIST_LAYOUTS = Object.freeze({ phone: CARD_LAYOUT, short: LINE_LAYOUT });

export const PICK_STATES = Object.freeze({
  select: 'select',
  source: 'source',
  target: 'target',
  blocked: 'blocked',
});

export const listLayoutOf = (shellClass) =>
  Object.hasOwn(LIST_LAYOUTS, shellClass) ? LIST_LAYOUTS[shellClass] : null;

export const pickStateOf = (row, mode, isLinkTarget) => {
  if (row.kind !== 'task' || mode.kind === 'browse') return null;
  if (mode.kind === 'select') return PICK_STATES.select;
  if (mode.kind !== 'link') throw new RangeError(`Unknown touch mode "${mode.kind}"`);
  if (row.id === mode.taskId) return PICK_STATES.source;
  return isLinkTarget(row.id) ? PICK_STATES.target : PICK_STATES.blocked;
};

export const taskMeta = ({ task, span, calendar, childCount }) => {
  const dates = formatSpanDates(calendar, span);
  if (childCount > 0) return joinSummary(dates, formatCount(childCount, 'subtask', 'subtasks'), task.owner);
  if (task.milestone) return joinSummary(dates, task.owner);
  return joinSummary(dates, formatShortDays(task.durationDays), task.owner);
};

export const progressShare = (task, summary) => (summary ? 0 : task.progressPercent / PROGRESS_MAX);

const describeTask = (row, context, pick) => {
  const { task } = row;
  const span = context.schedule.tasks.get(task.id);
  const card = context.layout === CARD_LAYOUT;
  return {
    layout: context.layout,
    name: task.name,
    status: task.status,
    milestone: task.milestone,
    summary: span.summary,
    collapsed: row.collapsed,
    color: row.phase.color,
    progress: progressShare(task, span.summary),
    pin: card ? task.startNoEarlierThan : null,
    meta: card
      ? taskMeta({
          task,
          span,
          calendar: context.schedule.calendar,
          childCount: context.index.childIdsOf(task.id).length,
        })
      : null,
    critical: card && context.showCritical && span.critical,
    pick,
  };
};

const describeGroup = (row, context) => {
  const span = context.schedule.phases.get(row.id);
  return {
    layout: context.layout,
    name: row.phase.name,
    color: row.phase.color,
    count: tasksInPhase(context.chart, row.id).length,
    collapsed: row.collapsed,
    range: context.layout === CARD_LAYOUT && span ? formatSpanDates(context.schedule.calendar, span) : '',
  };
};

export const createListDescriber = (viewModel, layout) => {
  const context = {
    layout,
    chart: viewModel.chart,
    schedule: viewModel.schedule,
    showCritical: viewModel.showCritical,
    index: indexTasks(viewModel.chart.tasks),
  };
  return (row, pick) => (row.kind === 'phase' ? describeGroup(row, context) : describeTask(row, context, pick));
};
