export const CHART_FORMAT = 'waterfall-chart';
export const PREVIOUS_CHART_VERSION = 2;
export const LINK_BENDS_VERSION = 3;
export const GROUP_GAPS_VERSION = 4;
export const ROUTE_POINTS_VERSION = 5;
export const ROUTE_DAYS_VERSION = 6;
export const CHART_VERSION = ROUTE_DAYS_VERSION;
export const GAP_ROWS_MIN = 0;
export const GAP_ROWS_MAX = 50;
export const LINK_BEND_MIN = 0;
export const LINK_BEND_MAX = 1;
export const ROUTE_POINTS_MAX = 24;
export const ROUTE_Y_LIMIT = 100;

export const TASK_STATUSES = Object.freeze(['not-started', 'in-progress', 'blocked', 'done']);

export const PROGRESS_MIN = 0;
export const PROGRESS_MAX = 100;
export const DEFAULT_DURATION = 5;
export const MILESTONE_DURATION = 0;
export const MAX_DURATION = 3650;
export const ROUTE_X_LIMIT = MAX_DURATION;

const ID_SUFFIX_LENGTH = 8;

export const PHASE_PALETTE = Object.freeze([
  '#3a6ff7',
  '#0f9d8a',
  '#c2410c',
  '#7c3aed',
  '#b45309',
  '#be185d',
  '#15803d',
  '#0369a1',
  '#9333ea',
  '#4d7c0f',
]);

export const createId = (prefix) =>
  `${prefix}-${crypto.randomUUID().slice(0, ID_SUFFIX_LENGTH)}`;

export const createChart = ({ title, projectStart }) => ({
  format: CHART_FORMAT,
  version: CHART_VERSION,
  id: createId('chart'),
  title,
  projectStart,
  skipWeekends: false,
  phases: [],
  tasks: [],
  linkBends: {},
});

export const createPhase = ({ name, color }) => ({
  id: createId('phase'),
  name,
  color,
  gapRows: GAP_ROWS_MIN,
});

export const createTask = ({ phaseId, name, parentId = null }) => ({
  id: createId('task'),
  phaseId,
  parentId,
  name,
  owner: '',
  durationDays: DEFAULT_DURATION,
  startNoEarlierThan: null,
  dependsOn: [],
  status: 'not-started',
  progressPercent: PROGRESS_MIN,
  milestone: false,
  notes: '',
  cost: '',
});

export const nextPhaseColor = (chart) =>
  PHASE_PALETTE[chart.phases.length % PHASE_PALETTE.length];

export const tasksInPhase = (chart, phaseId) =>
  chart.tasks.filter((task) => task.phaseId === phaseId);

export const findTask = (chart, taskId) => chart.tasks.find((task) => task.id === taskId);

export const findPhase = (chart, phaseId) =>
  chart.phases.find((phase) => phase.id === phaseId);
