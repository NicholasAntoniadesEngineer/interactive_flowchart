import { html } from './dom.js';
import { SUMMARY_SEPARATOR, finishDayOf, formatDayMonth, formatWeekdayDate } from './format.js';
import { icon } from './icons.js';
import { buildRows } from './timeline/rowLayout.js';

const DONE = 'done';
const NOT_STARTED = 'not-started';
const ORDER_ROW_HEIGHT = 1;
const DATE_MARK = SUMMARY_SEPARATOR.trimStart();

export const isLate = ({ task, span, finish, today }) =>
  task.status !== DONE && (finish < today || (task.status === NOT_STARTED && span.start < today));

const leavesInOrder = (chart) =>
  buildRows(chart, new Set(), ORDER_ROW_HEIGHT)
    .filter((row) => row.kind === 'task' && !row.hasChildren)
    .map((row) => row.task);

const earliest = (entries) =>
  entries.reduce((best, entry) => (best === null || entry.span.start < best.span.start ? entry : best), null);

export const summarizeChart = ({ chart, schedule, today }) => {
  const entries = leavesInOrder(chart).map((task) => {
    const span = schedule.tasks.get(task.id);
    return { task, span, finish: finishDayOf(schedule.calendar, span) };
  });
  const late = entries.filter((entry) => isLate({ ...entry, today }));
  const next = earliest(
    entries.filter(({ task, span }) => task.milestone && task.status !== DONE && span.start >= today),
  );
  return {
    finish: finishDayOf(schedule.calendar, { start: schedule.projectStart, end: schedule.projectEnd }),
    lateCount: late.length,
    firstLateId: late.length > 0 ? late[0].task.id : null,
    next: next ? { taskId: next.task.id, name: next.task.name, day: next.span.start } : null,
  };
};

const chip = ({ className, label, tip, taskId, active, reveal }, ...children) =>
  html(
    'button',
    {
      type: 'button',
      class: `list-summary-chip ${className}`,
      'aria-label': label,
      'data-tip': tip,
      disabled: !active,
      onClick: () => reveal(taskId),
    },
    ...children,
  );

const finishFact = (finish) =>
  html(
    'span',
    { class: 'list-summary-finish', 'data-tip': 'Last working day of the plan' },
    html('span', { class: 'list-summary-word' }, 'Finishes'),
    html('span', { class: 'list-summary-long' }, formatWeekdayDate(finish)),
    html('span', { class: 'list-summary-short' }, formatDayMonth(finish)),
  );

const lateChip = (summary, options) =>
  chip(
    {
      ...options,
      className: 'list-summary-late',
      label: `${summary.lateCount} late. Select the first`,
      tip: 'Select the first late task',
      taskId: summary.firstLateId,
    },
    html('span', null, `${summary.lateCount} late`),
  );

const nextChip = (next, options) =>
  chip(
    {
      ...options,
      className: 'list-summary-next',
      label: `Next milestone: ${next.name}, ${formatDayMonth(next.day)}`,
      tip: 'Select the next milestone',
      taskId: next.taskId,
    },
    html('span', { class: 'list-summary-word' }, 'Next:'),
    html('span', { class: 'list-summary-glyph' }, icon('milestone')),
    html('span', { class: 'list-summary-name' }, next.name),
    html('span', { class: 'list-summary-date' }, `${DATE_MARK}${formatDayMonth(next.day)}`),
  );

export const buildSummaryStrip = (summary, { active, reveal }) =>
  html(
    'div',
    { class: 'list-summary', role: 'group', 'aria-label': 'Plan summary' },
    html(
      'div',
      { class: 'list-summary-facts' },
      finishFact(summary.finish),
      summary.lateCount > 0 ? lateChip(summary, { active, reveal }) : null,
      summary.next ? nextChip(summary.next, { active, reveal }) : null,
    ),
  );
