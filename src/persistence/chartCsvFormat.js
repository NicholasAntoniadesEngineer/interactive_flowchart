import { isoFromDay } from '../domain/calendar.js';
import { indexTasks } from '../domain/hierarchy.js';
import { scheduleChart } from '../domain/schedule.js';

export const COLUMNS = Object.freeze({
  type: 'Type',
  number: '#',
  name: 'Name',
  group: 'Group',
  parent: 'Parent #',
  owner: 'Owner',
  start: 'Start',
  finish: 'Finish',
  days: 'Days',
  dependsOn: 'Depends on',
  notBefore: 'Not before',
  status: 'Status',
  progress: 'Progress %',
  cost: 'Cost',
  notes: 'Notes',
  colour: 'Colour',
  gapRows: 'Space above',
  skipWeekends: 'Skip weekends',
  id: 'ID',
  exported: 'Exported',
});

export const COLUMN_KEYS = Object.freeze(Object.keys(COLUMNS));

export const CSV_COLUMNS = Object.freeze(Object.values(COLUMNS));

export const HEADER_ALIASES = Object.freeze({ progress: 'progress', color: 'colour', parent: 'parent' });

export const ROW_TYPES = Object.freeze({ project: 'Project', group: 'Group', task: 'Task', milestone: 'Milestone' });

export const STATUS_LABELS = Object.freeze({
  'not-started': 'Not started',
  'in-progress': 'In progress',
  blocked: 'Blocked',
  done: 'Done',
});

export const YES_LABEL = 'Yes';
export const NO_LABEL = 'No';
export const REVISION_PREFIX = 'revision:';
export const EXPORTED_SEPARATOR = '|';
export const DEPENDS_SEPARATOR = '; ';
export const CSV_EXTENSION = '.csv';
export const FIRST_NUMBER = 1;

const spanCells = (calendar, span) => ({
  start: isoFromDay(span.start),
  finish: isoFromDay(span.end > span.start ? calendar.lastWorkdayBefore(span.end) : span.start),
  days: calendar.workdaysBetween(span.start, span.end),
});

export const computedCells = (chart) => {
  const schedule = scheduleChart(chart);
  const { calendar } = schedule;
  const tasks = new Map(
    chart.tasks.map((task) => {
      const span = schedule.tasks.get(task.id);
      const cells = spanCells(calendar, span);
      return [task.id, span.summary ? cells : { ...cells, days: task.durationDays }];
    }),
  );
  const phases = new Map(
    chart.phases.map((phase) => {
      const span = schedule.phases.get(phase.id);
      return [phase.id, span ? spanCells(calendar, span) : null];
    }),
  );
  const project = {
    ...spanCells(calendar, { start: schedule.projectStart, end: schedule.projectEnd }),
    start: chart.projectStart,
  };
  return { schedule, tasks, phases, project };
};

export const outlineOf = (chart) => {
  const index = indexTasks(chart.tasks);
  const branch = (taskId) => [index.byId.get(taskId), ...index.childIdsOf(taskId).flatMap(branch)];
  return chart.phases.map((phase) => ({ phase, tasks: index.rootIdsOf(phase.id).flatMap(branch) }));
};

export const exportedCell = (cells) =>
  cells ? [cells.start, cells.finish, cells.days].join(EXPORTED_SEPARATOR) : '';
