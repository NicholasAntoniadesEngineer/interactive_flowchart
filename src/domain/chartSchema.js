import { isIsoDate } from './calendar.js';
import {
  CHART_FORMAT,
  CHART_VERSION,
  GAP_ROWS_MAX,
  GAP_ROWS_MIN,
  GROUP_GAPS_VERSION,
  LINK_BENDS_VERSION,
  LINK_BEND_MAX,
  LINK_BEND_MIN,
  MAX_DURATION,
  ROUTE_DAYS_VERSION,
  ROUTE_POINTS_MAX,
  ROUTE_POINTS_VERSION,
  ROUTE_X_LIMIT,
  ROUTE_Y_LIMIT,
  MILESTONE_DURATION,
  PREVIOUS_CHART_VERSION,
  PROGRESS_MAX,
  PROGRESS_MIN,
  TASK_STATUSES,
} from './chart.js';
import { hasDependencyCycle } from './dependencyGraph.js';
import { scheduleChart } from './schedule.js';
import { indexTasks } from './hierarchy.js';

const JSON_INDENT = 2;
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export const CHART_KEYS = Object.freeze([
  'format',
  'version',
  'id',
  'title',
  'projectStart',
  'skipWeekends',
  'phases',
  'tasks',
  'linkBends',
]);

const PREVIOUS_CHART_KEYS = Object.freeze(CHART_KEYS.filter((key) => key !== 'linkBends'));

export const PHASE_KEYS = Object.freeze(['id', 'name', 'color', 'gapRows']);
const PREVIOUS_PHASE_KEYS = Object.freeze(PHASE_KEYS.filter((key) => key !== 'gapRows'));

export const TASK_KEYS = Object.freeze([
  'id',
  'phaseId',
  'parentId',
  'name',
  'owner',
  'durationDays',
  'startNoEarlierThan',
  'dependsOn',
  'status',
  'progressPercent',
  'milestone',
  'notes',
  'cost',
]);

export class ChartFormatError extends Error {
  constructor(path, problem) {
    super(`${path}: ${problem}`);
    this.name = 'ChartFormatError';
  }
}

const fail = (path, problem) => {
  throw new ChartFormatError(path, problem);
};

const expectRecord = (value, path, keys) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(path, 'expected an object');
  }
  const present = Object.keys(value);
  const missing = keys.filter((key) => !present.includes(key));
  const unknown = present.filter((key) => !keys.includes(key));
  if (missing.length > 0) fail(path, `missing ${missing.join(', ')}`);
  if (unknown.length > 0) fail(path, `unknown ${unknown.join(', ')}`);
  return value;
};

const expectString = (value, path, { nonEmpty = false } = {}) => {
  if (typeof value !== 'string') fail(path, 'expected text');
  if (nonEmpty && value.trim() === '') fail(path, 'must not be empty');
  return value;
};

const expectBoolean = (value, path) => {
  if (typeof value !== 'boolean') fail(path, 'expected true or false');
  return value;
};

const expectInteger = (value, path, minimum, maximum = Number.MAX_SAFE_INTEGER) => {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    fail(path, `expected a whole number from ${minimum} to ${maximum}`);
  }
  return value;
};

const expectDate = (value, path) => {
  if (!isIsoDate(value)) fail(path, 'expected a date as YYYY-MM-DD');
  return value;
};

const expectOneOf = (value, path, options) => {
  if (!options.includes(value)) fail(path, `expected one of ${options.join(', ')}`);
  return value;
};

const expectArray = (value, path) => {
  if (!Array.isArray(value)) fail(path, 'expected a list');
  return value;
};

const expectUniqueIds = (records, path) => {
  const seen = new Set();
  for (const [index, record] of records.entries()) {
    if (seen.has(record.id)) fail(`${path}[${index}].id`, `duplicate id "${record.id}"`);
    seen.add(record.id);
  }
};

const parsePhase = (raw, path, keys) => {
  const phase = expectRecord(raw, path, keys);
  return {
    id: expectString(phase.id, `${path}.id`, { nonEmpty: true }),
    name: expectString(phase.name, `${path}.name`, { nonEmpty: true }),
    color: HEX_COLOR_PATTERN.test(phase.color)
      ? phase.color.toLowerCase()
      : fail(`${path}.color`, 'expected a colour as #rrggbb'),
    gapRows: keys.includes('gapRows')
      ? expectInteger(phase.gapRows, `${path}.gapRows`, GAP_ROWS_MIN, GAP_ROWS_MAX)
      : GAP_ROWS_MIN,
  };
};

const parseTask = (raw, path) => {
  const task = expectRecord(raw, path, TASK_KEYS);
  const parsed = {
    id: expectString(task.id, `${path}.id`, { nonEmpty: true }),
    phaseId: expectString(task.phaseId, `${path}.phaseId`, { nonEmpty: true }),
    parentId:
      task.parentId === null
        ? null
        : expectString(task.parentId, `${path}.parentId`, { nonEmpty: true }),
    name: expectString(task.name, `${path}.name`, { nonEmpty: true }),
    owner: expectString(task.owner, `${path}.owner`),
    durationDays: expectInteger(
      task.durationDays,
      `${path}.durationDays`,
      MILESTONE_DURATION,
      MAX_DURATION,
    ),
    startNoEarlierThan:
      task.startNoEarlierThan === null
        ? null
        : expectDate(task.startNoEarlierThan, `${path}.startNoEarlierThan`),
    dependsOn: expectArray(task.dependsOn, `${path}.dependsOn`).map((id, index) =>
      expectString(id, `${path}.dependsOn[${index}]`, { nonEmpty: true }),
    ),
    status: expectOneOf(task.status, `${path}.status`, TASK_STATUSES),
    progressPercent: expectInteger(
      task.progressPercent,
      `${path}.progressPercent`,
      PROGRESS_MIN,
      PROGRESS_MAX,
    ),
    milestone: expectBoolean(task.milestone, `${path}.milestone`),
    notes: expectString(task.notes, `${path}.notes`),
    cost: expectString(task.cost, `${path}.cost`),
  };
  if (parsed.milestone && parsed.durationDays !== MILESTONE_DURATION) {
    fail(`${path}.durationDays`, `a milestone has duration ${MILESTONE_DURATION}`);
  }
  return parsed;
};

const expectReferences = (chart) => {
  const phaseIds = new Set(chart.phases.map((phase) => phase.id));
  const taskIds = new Set(chart.tasks.map((task) => task.id));
  for (const [index, task] of chart.tasks.entries()) {
    const path = `tasks[${index}]`;
    if (!phaseIds.has(task.phaseId)) fail(`${path}.phaseId`, `no phase "${task.phaseId}"`);
    if (new Set(task.dependsOn).size !== task.dependsOn.length) {
      fail(`${path}.dependsOn`, 'duplicate entries');
    }
    for (const predecessorId of task.dependsOn) {
      if (predecessorId === task.id) fail(`${path}.dependsOn`, 'a task cannot depend on itself');
      if (!taskIds.has(predecessorId)) fail(`${path}.dependsOn`, `no task "${predecessorId}"`);
    }
  }
};

const expectHierarchy = (chart) => {
  const byId = new Map(chart.tasks.map((task) => [task.id, task]));
  const index = indexTasks(chart.tasks);
  for (const [position, task] of chart.tasks.entries()) {
    const path = `tasks[${position}]`;
    if (task.parentId === null) continue;
    const parent = byId.get(task.parentId);
    if (!parent) fail(`${path}.parentId`, `no task "${task.parentId}"`);
    if (parent.phaseId !== task.phaseId) fail(`${path}.parentId`, 'parent is in another group');
    if (index.ancestorIdsOf(task.id).includes(task.id)) fail(`${path}.parentId`, 'parent loop');
  }
  for (const [position, task] of chart.tasks.entries()) {
    const path = `tasks[${position}]`;
    if (task.milestone && index.hasChildren(task.id)) {
      fail(`${path}.milestone`, 'a task with subtasks cannot be a milestone');
    }
    for (const predecessorId of task.dependsOn) {
      if (index.isRelated(task.id, predecessorId)) {
        fail(`${path}.dependsOn`, `"${predecessorId}" is its own parent or subtask`);
      }
    }
  }
};

const expectAcyclic = (chart) => {
  if (hasDependencyCycle(chart.tasks)) fail('tasks', 'dependency cycle');
};

const keysOf = (value) => (value !== null && typeof value === 'object' ? Object.keys(value) : []);

const DAY_PRECISION = 100;

const parseShare = (value, path) => {
  if (typeof value !== 'number' || !(value > LINK_BEND_MIN) || value > LINK_BEND_MAX) {
    fail(path, `expected a number above ${LINK_BEND_MIN} up to ${LINK_BEND_MAX}`);
  }
  return [{ x: value, y: LINK_BEND_MAX }];
};

const POINT_KEYS = Object.freeze(['x', 'y']);

const parseCoordinate = (value, path, minimum, maximum) => {
  if (typeof value !== 'number' || !(value >= minimum && value <= maximum)) {
    fail(path, `expected a number from ${minimum} to ${maximum}`);
  }
  return value;
};

const routeParser = ({ xMinimum, xMaximum, yMinimum, yMaximum }) => (value, path) => {
  const points = expectArray(value, path).map((point, index) => {
    const pointPath = `${path}[${index}]`;
    const record = expectRecord(point, pointPath, POINT_KEYS);
    return {
      x: parseCoordinate(record.x, `${pointPath}.x`, xMinimum, xMaximum),
      y: parseCoordinate(record.y, `${pointPath}.y`, yMinimum, yMaximum),
    };
  });
  if (points.length === 0 || points.length > ROUTE_POINTS_MAX) {
    fail(path, `expected 1 to ${ROUTE_POINTS_MAX} points`);
  }
  return points;
};

const parseShareRoute = routeParser({ xMinimum: LINK_BEND_MIN, xMaximum: LINK_BEND_MAX, yMinimum: LINK_BEND_MIN, yMaximum: LINK_BEND_MAX });

const parseRoute = routeParser({ xMinimum: -ROUTE_X_LIMIT, xMaximum: ROUTE_X_LIMIT, yMinimum: -ROUTE_Y_LIMIT, yMaximum: ROUTE_Y_LIMIT });

const LEGACY_ROW_PIXELS = 34;
const LEGACY_STUB_RATIO = 0.3;
const LEGACY_DAY_PIXELS = 14;
const LEGACY_STUB_DAYS = (LEGACY_ROW_PIXELS * LEGACY_STUB_RATIO) / LEGACY_DAY_PIXELS;
const LEGACY_STUBS = 2;

const inDays = (share, gapDays) =>
  Math.round((LEGACY_STUB_DAYS + share * (gapDays - LEGACY_STUBS * LEGACY_STUB_DAYS)) * DAY_PRECISION) / DAY_PRECISION;

const routesInDays = (chart) => {
  const schedule = scheduleChart({ ...chart, linkBends: {} });
  const gapOf = (successorId, predecessorId) =>
    schedule.tasks.get(successorId).start - schedule.tasks.get(predecessorId).end;
  return Object.fromEntries(
    Object.entries(chart.linkBends)
      .map(([successorId, bends]) => [
        successorId,
        Object.fromEntries(
          Object.entries(bends)
            .filter(([predecessorId]) => gapOf(successorId, predecessorId) >= LEGACY_STUBS * LEGACY_STUB_DAYS)
            .map(([predecessorId, points]) => [
              predecessorId,
              points.map((point) => ({ x: inDays(point.x, gapOf(successorId, predecessorId)), y: point.y })),
            ]),
        ),
      ])
      .filter(([, bends]) => Object.keys(bends).length > 0),
  );
};

const parseLinkBends = (value, tasks, path, parseEntry) => {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return Object.fromEntries(
    Object.entries(expectRecord(value, path, keysOf(value))).map(([successorId, bends]) => {
      const successorPath = `${path}.${successorId}`;
      const successor = byId.get(successorId) ?? fail(successorPath, `no task "${successorId}"`);
      const entries = Object.entries(expectRecord(bends, successorPath, keysOf(bends)));
      if (entries.length === 0) fail(successorPath, 'expected at least one link');
      return [
        successorId,
        Object.fromEntries(
          entries.map(([predecessorId, entry]) => {
            const linkPath = `${successorPath}.${predecessorId}`;
            if (!successor.dependsOn.includes(predecessorId)) fail(linkPath, 'no such link');
            return [predecessorId, parseEntry(entry, linkPath)];
          }),
        ),
      ];
    }),
  );
};

const KNOWN_VERSIONS = Object.freeze([
  PREVIOUS_CHART_VERSION,
  LINK_BENDS_VERSION,
  GROUP_GAPS_VERSION,
  ROUTE_POINTS_VERSION,
  ROUTE_DAYS_VERSION,
]);

const linkBendsOf = (chart, tasks, version) => {
  if (version < LINK_BENDS_VERSION) return {};
  const parseEntry =
    version < ROUTE_POINTS_VERSION ? parseShare : version < ROUTE_DAYS_VERSION ? parseShareRoute : parseRoute;
  return parseLinkBends(chart.linkBends, tasks, 'chart.linkBends', parseEntry);
};

const versionOf = (raw) => {
  const version = raw !== null && typeof raw === 'object' ? raw.version : undefined;
  return KNOWN_VERSIONS.includes(version) ? version : CHART_VERSION;
};

export const parseChart = (raw) => {
  const version = versionOf(raw);
  const previous = version < LINK_BENDS_VERSION;
  const phaseKeys = version < GROUP_GAPS_VERSION ? PREVIOUS_PHASE_KEYS : PHASE_KEYS;
  const chart = expectRecord(raw, 'chart', previous ? PREVIOUS_CHART_KEYS : CHART_KEYS);
  if (chart.format !== CHART_FORMAT) fail('chart.format', `expected "${CHART_FORMAT}"`);
  if (!KNOWN_VERSIONS.includes(chart.version)) {
    fail('chart.version', `expected ${KNOWN_VERSIONS.join(', ')}`);
  }
  const parsed = {
    format: CHART_FORMAT,
    version: CHART_VERSION,
    id: expectString(chart.id, 'chart.id', { nonEmpty: true }),
    title: expectString(chart.title, 'chart.title', { nonEmpty: true }),
    projectStart: expectDate(chart.projectStart, 'chart.projectStart'),
    skipWeekends: expectBoolean(chart.skipWeekends, 'chart.skipWeekends'),
    phases: expectArray(chart.phases, 'chart.phases').map((phase, index) =>
      parsePhase(phase, `phases[${index}]`, phaseKeys),
    ),
    tasks: expectArray(chart.tasks, 'chart.tasks').map((task, index) =>
      parseTask(task, `tasks[${index}]`),
    ),
  };
  expectUniqueIds(parsed.phases, 'phases');
  expectUniqueIds(parsed.tasks, 'tasks');
  parsed.linkBends = linkBendsOf(chart, parsed.tasks, version);
  expectReferences(parsed);
  expectHierarchy(parsed);
  expectAcyclic(parsed);
  if (version < ROUTE_DAYS_VERSION) parsed.linkBends = routesInDays(parsed);
  return parsed;
};

export const parseChartText = (text) => {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new ChartFormatError('file', `not valid JSON (${error.message})`);
  }
  return parseChart(raw);
};

const pick = (record, keys) => Object.fromEntries(keys.map((key) => [key, record[key]]));

const sortedEntries = (record, map = (value) => value) =>
  Object.fromEntries(
    Object.keys(record)
      .sort()
      .map((key) => [key, map(record[key])]),
  );

export const serializeChart = (chart) => {
  const ordered = {
    ...pick(chart, CHART_KEYS),
    phases: chart.phases.map((phase) => pick(phase, PHASE_KEYS)),
    tasks: chart.tasks.map((task) => pick(task, TASK_KEYS)),
    linkBends: sortedEntries(chart.linkBends, (bends) =>
      sortedEntries(bends, (points) => points.map((point) => ({ x: point.x, y: point.y }))),
    ),
  };
  return `${JSON.stringify(ordered, null, JSON_INDENT)}\n`;
};
