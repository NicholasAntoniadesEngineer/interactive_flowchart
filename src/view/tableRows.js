import { dayFromIso } from '../domain/calendar.js';
import { tasksInPhase } from '../domain/chart.js';
import { html } from './dom.js';
import { STATUS_LABELS, formatDayMonth, formatFullDate } from './format.js';
import { icon } from './icons.js';

export const TABLE_COLUMNS = Object.freeze([
  { id: 'name', label: 'Task', tip: 'Task name. Double-click or double-tap a name to rename it' },
  { id: 'owner', label: 'Owner', tip: 'Person responsible for the task' },
  { id: 'start', label: 'Start', tip: 'Scheduled start date' },
  { id: 'days', label: 'Days', tip: 'Working days the task takes' },
]);

const PHASE_LEVEL = 1;
const TASK_LEVEL_OFFSET = 2;
const TASK_DEPTH_OFFSET = 1;

const TOGGLE_LABELS = Object.freeze({
  phase: { collapsed: 'Expand group', expanded: 'Collapse group' },
  task: { collapsed: 'Expand subtasks', expanded: 'Collapse subtasks' },
});

const TOGGLE_TIPS = Object.freeze({
  phase: { collapsed: 'Show the tasks in this group', expanded: 'Hide the tasks in this group' },
  task: { collapsed: 'Show the subtasks', expanded: 'Hide the subtasks' },
});

export const rowKey = (row) => `${row.kind}:${row.id}`;

const workdaysOf = (viewModel, span) =>
  String(viewModel.schedule.calendar.workdaysBetween(span.start, span.end));

const phaseDetails = (row, viewModel) => {
  const span = viewModel.schedule.phases.get(row.id);
  return {
    name: row.phase.name,
    color: row.phase.color,
    count: tasksInPhase(viewModel.chart, row.id).length,
    collapsed: row.collapsed,
    start: span ? formatDayMonth(span.start) : '',
    startTip: span ? `Group starts ${formatFullDate(span.start)}` : '',
    days: span ? workdaysOf(viewModel, span) : '',
  };
};

const taskDays = (viewModel, task, scheduled) => {
  if (scheduled.summary) return workdaysOf(viewModel, scheduled);
  return task.milestone ? '' : String(task.durationDays);
};

const taskDetails = (row, viewModel) => {
  const { task } = row;
  const scheduled = viewModel.schedule.tasks.get(task.id);
  return {
    name: task.name,
    owner: task.owner,
    status: task.status,
    milestone: task.milestone,
    summary: scheduled.summary,
    depth: row.depth,
    hasChildren: row.hasChildren,
    collapsed: row.collapsed,
    pin: task.startNoEarlierThan,
    start: formatDayMonth(scheduled.start),
    startTip: `${scheduled.summary ? 'First subtask starts' : 'Starts'} ${formatFullDate(scheduled.start)}`,
    days: taskDays(viewModel, task, scheduled),
    critical: viewModel.showCritical && scheduled.critical,
  };
};

export const describeRow = (row, viewModel) =>
  row.kind === 'phase' ? phaseDetails(row, viewModel) : taskDetails(row, viewModel);

const cell = (columnId, ...children) =>
  html('div', { class: `cell cell-${columnId}`, role: 'gridcell' }, ...children);

const actionButton = ({ iconName, label, tip, run, tone = '' }) =>
  html(
    'button',
    {
      type: 'button',
      class: `row-action ${tone}`.trim(),
      tabIndex: -1,
      'aria-label': label,
      'data-tip': tip,
      onClick: (event) => {
        event.stopPropagation();
        run();
      },
    },
    icon(iconName),
  );

export const rowAriaLevel = (row) => (row.kind === 'phase' ? PHASE_LEVEL : row.depth + TASK_LEVEL_OFFSET);

export const toggleButton = (row, details, handlers) => {
  const state = details.collapsed ? 'collapsed' : 'expanded';
  return html(
    'button',
    {
      type: 'button',
      class: 'row-toggle',
      tabIndex: -1,
      'aria-label': TOGGLE_LABELS[row.kind][state],
      'data-tip': TOGGLE_TIPS[row.kind][state],
      onClick: (event) => {
        event.stopPropagation();
        handlers.actions.toggleCollapsed(row.id);
      },
    },
    icon('chevron'),
  );
};

const toggleSlot = (row, details, handlers) =>
  row.kind === 'phase' || details.hasChildren
    ? toggleButton(row, details, handlers)
    : html('span', { class: 'row-toggle-spacer', 'aria-hidden': 'true' });

const renameInput = (row, handlers) =>
  html('input', {
    class: 'row-name-input',
    type: 'text',
    value: handlers.editing().draft,
    'aria-label': row.kind === 'task' ? 'Task name' : 'Group name',
    onClick: (event) => event.stopPropagation(),
    onInput: (event) => {
      handlers.updateDraft(event.target.value);
      event.target.removeAttribute('aria-invalid');
    },
    onKeydown: (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') {
        event.preventDefault();
        handlers.finishRename(true, true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        handlers.finishRename(false, true);
      }
    },
    onBlur: () => handlers.finishRename(handlers.editing()?.draft.trim() !== '', false),
  });

export const nameField = (row, details, handlers) =>
  handlers.editing()?.key === rowKey(row)
    ? renameInput(row, handlers)
    : html('span', { class: 'row-name' }, details.name);

export const pinGlyph = (pin) =>
  html(
    'span',
    {
      class: 'pin-glyph',
      'data-tip': `Starts no earlier than ${formatFullDate(dayFromIso(pin))}`,
    },
    icon('pin'),
    html('span', { class: 'visually-hidden' }, 'Pinned'),
  );

export const milestoneGlyph = () =>
  html(
    'span',
    { class: 'milestone-glyph', 'data-tip': 'Milestone: a checkpoint with no duration' },
    icon('milestone'),
  );

export const phaseSwatch = (color) =>
  html('span', {
    class: 'phase-swatch',
    style: { '--phase-color': color },
    'data-tip': 'Group colour, used for its bars',
    'aria-hidden': 'true',
  });

const startCell = (details) =>
  cell(
    'start',
    details.pin ? pinGlyph(details.pin) : null,
    html('span', { 'data-tip': details.startTip }, details.start),
  );

const daysCell = (details) =>
  cell(
    'days',
    details.summary
      ? html('span', { 'data-tip': 'Working days from the first start to the last finish' }, details.days)
      : details.days,
  );

const phaseCells = (row, details, handlers) => [
  cell(
    'name',
    toggleSlot(row, details, handlers),
    phaseSwatch(details.color),
    nameField(row, details, handlers),
    html('span', { class: 'row-count', 'data-tip': 'Tasks in this group' }, String(details.count)),
  ),
  cell('owner'),
  startCell(details),
  cell('days', details.days),
  html(
    'div',
    { class: 'row-actions', role: 'gridcell' },
    actionButton({
      iconName: 'plus',
      label: 'Add task',
      tip: 'Add a task at the end of this group',
      run: () => handlers.actions.addTask({ phaseId: row.id }),
    }),
    actionButton({
      iconName: 'trash',
      label: 'Delete group',
      tip: 'Delete this group and its tasks',
      run: () => handlers.actions.deletePhase(row.id),
      tone: 'row-action-danger',
    }),
  ),
];

const statusDot = (status) =>
  html(
    'span',
    {
      class: 'status-dot',
      dataset: { status },
      'data-tip': `Status: ${STATUS_LABELS[status].toLowerCase()}`,
    },
    html('span', { class: 'visually-hidden' }, STATUS_LABELS[status]),
  );

const taskCells = (row, details, handlers) => [
  cell(
    'name',
    toggleSlot(row, details, handlers),
    statusDot(details.status),
    details.milestone ? milestoneGlyph() : null,
    nameField(row, details, handlers),
  ),
  cell('owner', html('span', { class: 'cell-text' }, details.owner)),
  startCell(details),
  daysCell(details),
  html(
    'div',
    { class: 'row-actions', role: 'gridcell' },
    actionButton({
      iconName: 'rowBelow',
      label: 'Add task below',
      tip: 'Add a task below this one',
      run: () => handlers.actions.addTask({ afterTaskId: row.id }),
    }),
    actionButton({
      iconName: 'subtask',
      label: 'Add subtask',
      tip: 'Add a subtask inside this task',
      run: () => handlers.actions.addTask({ parentId: row.id }),
    }),
    actionButton({
      iconName: 'trash',
      label: 'Delete task',
      tip: '',
      run: () => handlers.deleteTaskRow(row),
      tone: 'row-action-danger row-delete-task',
    }),
  ),
];

const rowClass = (row, details) =>
  [
    'table-row',
    `table-row--${row.kind}`,
    details.summary ? 'table-row--summary' : null,
  ]
    .filter(Boolean)
    .join(' ');

export const buildTableRow = (row, details, handlers) => {
  const expandable = row.kind === 'phase' || details.hasChildren;
  return html(
    'div',
    {
      class: rowClass(row, details),
      role: 'row',
      dataset: details.critical ? { rowKey: rowKey(row), critical: 'true' } : { rowKey: rowKey(row) },
      'aria-level': rowAriaLevel(row),
      'aria-expanded': expandable ? String(!details.collapsed) : null,
      style: {
        top: `${row.top}px`,
        height: `${row.height}px`,
        '--row-depth': String(row.kind === 'phase' ? 0 : row.depth + TASK_DEPTH_OFFSET),
      },
      onKeydown: handlers.onRowKeydown(row),
    },
    row.kind === 'phase' ? phaseCells(row, details, handlers) : taskCells(row, details, handlers),
  );
};
