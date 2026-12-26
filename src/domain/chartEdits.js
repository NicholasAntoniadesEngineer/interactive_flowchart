import {
  DEFAULT_DURATION,
  ROUTE_POINTS_MAX,
  ROUTE_X_LIMIT,
  ROUTE_Y_LIMIT,
  MILESTONE_DURATION,
  PROGRESS_MAX,
  findTask,
} from './chart.js';
import { canDependOn, hasDependencyCycle } from './dependencyGraph.js';
import { indexTasks } from './hierarchy.js';

export class ChartEditError extends Error {
  constructor(problem) {
    super(problem);
    this.name = 'ChartEditError';
  }
}

const replaceWhere = (records, id, update) =>
  records.map((record) => (record.id === id ? update(record) : record));

const moveWithin = (records, index, targetIndex) => {
  const reordered = [...records];
  const [moved] = reordered.splice(index, 1);
  reordered.splice(targetIndex, 0, moved);
  return reordered;
};

const requireTask = (chart, taskId) => {
  const task = findTask(chart, taskId);
  if (!task) throw new ChartEditError(`No task "${taskId}"`);
  return task;
};

const lastIndexOfSubtree = (chart, taskId) => {
  const subtree = new Set([taskId, ...indexTasks(chart.tasks).descendantIdsOf(taskId)]);
  return chart.tasks.findLastIndex((task) => subtree.has(task.id));
};

const siblingsOf = (chart, task) =>
  chart.tasks.filter(
    (candidate) => candidate.phaseId === task.phaseId && candidate.parentId === task.parentId,
  );

const insertAt = (chart, index, task) => {
  const tasks = [...chart.tasks];
  tasks.splice(index, 0, task);
  return { ...chart, tasks };
};

const assertNoLinksWithinBranch = (chart) => {
  const index = indexTasks(chart.tasks);
  for (const task of chart.tasks) {
    if (task.dependsOn.some((predecessorId) => index.isRelated(task.id, predecessorId))) {
      throw new ChartEditError(`Remove links between "${task.name}" and its parent tasks first`);
    }
  }
  return chart;
};

const keptBends = (chart) => {
  const byId = new Map(chart.tasks.map((task) => [task.id, task]));
  return Object.fromEntries(
    Object.entries(chart.linkBends)
      .map(([successorId, bends]) => [
        successorId,
        Object.fromEntries(
          Object.entries(bends).filter(([predecessorId]) => byId.get(successorId)?.dependsOn.includes(predecessorId)),
        ),
      ])
      .filter(([, bends]) => Object.keys(bends).length > 0),
  );
};

const countBends = (linkBends) =>
  Object.values(linkBends).reduce((count, bends) => count + Object.keys(bends).length, 0);

const withoutStaleBends = (chart) => {
  const linkBends = keptBends(chart);
  return countBends(linkBends) === countBends(chart.linkBends) ? chart : { ...chart, linkBends };
};

export const linkRouteOf = (chart, predecessorId, successorId) =>
  chart.linkBends[successorId]?.[predecessorId] ?? null;

const sameRoute = (left, right) =>
  left !== null &&
  right !== null &&
  left.length === right.length &&
  left.every((point, index) => point.x === right[index].x && point.y === right[index].y);

const requirePoint = (point) => {
  const within = (value, limit) => typeof value === 'number' && value >= -limit && value <= limit;
  if (!within(point?.x, ROUTE_X_LIMIT) || !within(point?.y, ROUTE_Y_LIMIT)) {
    throw new RangeError(`A route point needs x within ${ROUTE_X_LIMIT} days and y within ${ROUTE_Y_LIMIT}`);
  }
  return Object.freeze({ x: point.x, y: point.y });
};

const withRoute = (chart, predecessorId, successorId, route) => {
  if (!requireTask(chart, successorId).dependsOn.includes(predecessorId)) {
    throw new ChartEditError('That link no longer exists');
  }
  const others = Object.fromEntries(
    Object.entries(chart.linkBends[successorId] ?? {}).filter(([id]) => id !== predecessorId),
  );
  const bends = route === null ? others : { ...others, [predecessorId]: route };
  const linkBends = Object.fromEntries(
    Object.entries({ ...chart.linkBends, [successorId]: bends }).filter(
      ([, entries]) => Object.keys(entries).length > 0,
    ),
  );
  return { ...chart, linkBends };
};

export const setLinkRoute = (chart, predecessorId, successorId, points) => {
  if (points.length === 0 || points.length > ROUTE_POINTS_MAX) {
    throw new ChartEditError(`A link has 1 to ${ROUTE_POINTS_MAX} bend points`);
  }
  const route = Object.freeze(points.map(requirePoint));
  if (sameRoute(linkRouteOf(chart, predecessorId, successorId), route)) {
    requireTask(chart, successorId);
    return chart;
  }
  return withRoute(chart, predecessorId, successorId, route);
};

export const resetLinkRoute = (chart, predecessorId, successorId) =>
  linkRouteOf(chart, predecessorId, successorId) === null
    ? chart
    : withRoute(chart, predecessorId, successorId, null);

export const renameChart = (chart, title) => ({ ...chart, title });

export const setProjectStart = (chart, projectStart) => ({ ...chart, projectStart });

export const setSkipWeekends = (chart, skipWeekends) => ({ ...chart, skipWeekends });

export const addPhase = (chart, phase) => ({ ...chart, phases: [...chart.phases, phase] });

export const updatePhase = (chart, phaseId, patch) => ({
  ...chart,
  phases: replaceWhere(chart.phases, phaseId, (phase) => ({ ...phase, ...patch })),
});

export const removePhase = (chart, phaseId) => {
  const removedTaskIds = new Set(
    chart.tasks.filter((task) => task.phaseId === phaseId).map((task) => task.id),
  );
  return withoutStaleBends({
    ...chart,
    phases: chart.phases.filter((phase) => phase.id !== phaseId),
    tasks: chart.tasks
      .filter((task) => !removedTaskIds.has(task.id))
      .map((task) => ({
        ...task,
        dependsOn: task.dependsOn.filter((id) => !removedTaskIds.has(id)),
      })),
  });
};

export const placePhase = (chart, phaseId, beforePhaseId) => {
  const phase = chart.phases.find((candidate) => candidate.id === phaseId);
  if (!phase) throw new ChartEditError(`No group "${phaseId}"`);
  if (beforePhaseId === phaseId) return chart;
  const remaining = chart.phases.filter((candidate) => candidate.id !== phaseId);
  const at =
    beforePhaseId === null ? remaining.length : remaining.findIndex((candidate) => candidate.id === beforePhaseId);
  if (at < 0) throw new ChartEditError(`No group "${beforePhaseId}"`);
  const phases = [...remaining];
  phases.splice(at, 0, phase);
  return phases.every((candidate, index) => candidate === chart.phases[index]) ? chart : { ...chart, phases };
};

export const arrangePhase = (chart, phaseId, { beforePhaseId, gaps }) => {
  const placed = placePhase(chart, phaseId, beforePhaseId);
  const phases = placed.phases.map((phase) =>
    Object.hasOwn(gaps, phase.id) && gaps[phase.id] !== phase.gapRows ? { ...phase, gapRows: gaps[phase.id] } : phase,
  );
  return phases.every((phase, index) => phase === placed.phases[index]) ? placed : { ...placed, phases };
};

export const placeTaskInNewGroup = (chart, taskId, { phase, beforePhaseId, gapRows, gaps }) => {
  requireTask(chart, taskId);
  const arranged = arrangePhase(addPhase(chart, phase), phase.id, {
    beforePhaseId,
    gaps: { ...gaps, [phase.id]: gapRows },
  });
  return placeTask(arranged, taskId, { phaseId: phase.id, parentId: null, beforeTaskId: null });
};

export const movePhase = (chart, phaseId, offset) => {
  const index = chart.phases.findIndex((phase) => phase.id === phaseId);
  const targetIndex = index + offset;
  if (index < 0 || targetIndex < 0 || targetIndex >= chart.phases.length) return chart;
  return { ...chart, phases: moveWithin(chart.phases, index, targetIndex) };
};

const asSummaryParent = (chart, parentId) =>
  findTask(chart, parentId)?.milestone
    ? replaceWhere(chart.tasks, parentId, (parent) => ({
        ...parent,
        milestone: false,
        durationDays: DEFAULT_DURATION,
      }))
    : chart.tasks;

export const addTask = (chart, task, afterTaskId = null) => {
  if (task.parentId) {
    const parent = requireTask(chart, task.parentId);
    const prepared = { ...chart, tasks: asSummaryParent(chart, parent.id) };
    return insertAt(prepared, lastIndexOfSubtree(prepared, parent.id) + 1, {
      ...task,
      phaseId: parent.phaseId,
    });
  }
  if (afterTaskId) {
    const anchor = requireTask(chart, afterTaskId);
    return insertAt(chart, lastIndexOfSubtree(chart, anchor.id) + 1, {
      ...task,
      phaseId: anchor.phaseId,
      parentId: anchor.parentId,
    });
  }
  const lastInPhase = chart.tasks.findLastIndex((candidate) => candidate.phaseId === task.phaseId);
  return insertAt(chart, lastInPhase < 0 ? chart.tasks.length : lastInPhase + 1, task);
};

const normalizeTaskPatch = (task, patch, hasChildren) => {
  if (hasChildren && patch.milestone) {
    throw new ChartEditError('A task with subtasks cannot be a milestone');
  }
  const next = { ...task, ...patch };
  if ('milestone' in patch && patch.milestone) next.durationDays = MILESTONE_DURATION;
  if ('durationDays' in patch && patch.durationDays !== MILESTONE_DURATION) {
    next.milestone = false;
  }
  if ('status' in patch && patch.status === 'done') next.progressPercent = PROGRESS_MAX;
  return next;
};

export const updateTask = (chart, taskId, patch) => {
  if ('parentId' in patch) throw new ChartEditError('Use setParent to change a parent');
  requireTask(chart, taskId);
  const index = indexTasks(chart.tasks);
  const subtree = new Set(index.descendantIdsOf(taskId));
  const movesGroup = 'phaseId' in patch;
  return {
    ...chart,
    tasks: chart.tasks.map((task) => {
      if (task.id === taskId) {
        const next = normalizeTaskPatch(task, patch, index.hasChildren(taskId));
        return movesGroup ? { ...next, parentId: null } : next;
      }
      return movesGroup && subtree.has(task.id) ? { ...task, phaseId: patch.phaseId } : task;
    }),
  };
};

export const setParent = (chart, taskId, parentId) => {
  const task = requireTask(chart, taskId);
  if (parentId === task.parentId) return chart;
  if (parentId !== null) {
    const parent = requireTask(chart, parentId);
    const index = indexTasks(chart.tasks);
    if (parentId === taskId || index.descendantIdsOf(taskId).includes(parentId)) {
      throw new ChartEditError('A task cannot be placed inside itself');
    }
    if (parent.milestone && index.hasChildren(parentId)) {
      throw new ChartEditError('A milestone cannot hold subtasks');
    }
  }
  const parent = parentId === null ? null : findTask(chart, parentId);
  const prepared = parentId === null ? chart : { ...chart, tasks: asSummaryParent(chart, parentId) };
  const subtree = new Set([taskId, ...indexTasks(chart.tasks).descendantIdsOf(taskId)]);
  const phaseId = parent?.phaseId ?? task.phaseId;
  const moved = prepared.tasks
    .filter((candidate) => subtree.has(candidate.id))
    .map((candidate) =>
      candidate.id === taskId ? { ...candidate, parentId, phaseId } : { ...candidate, phaseId },
    );
  const remaining = { ...prepared, tasks: prepared.tasks.filter((candidate) => !subtree.has(candidate.id)) };
  const anchorId = parentId ?? task.parentId;
  const insertIndex =
    anchorId === null
      ? remaining.tasks.findLastIndex((candidate) => candidate.phaseId === phaseId) + 1
      : lastIndexOfSubtree(remaining, anchorId) + 1;
  const tasks = [...remaining.tasks];
  tasks.splice(insertIndex, 0, ...moved);
  return assertNoLoop(assertNoLinksWithinBranch({ ...chart, tasks }));
};

export const indentTask = (chart, taskId) => {
  const task = requireTask(chart, taskId);
  const siblings = siblingsOf(chart, task);
  const previous = siblings[siblings.indexOf(task) - 1];
  if (!previous) throw new ChartEditError('No task above to nest under');
  return setParent(chart, taskId, previous.id);
};

export const outdentTask = (chart, taskId) => {
  const task = requireTask(chart, taskId);
  if (task.parentId === null) throw new ChartEditError('Task is already at the top level');
  return setParent(chart, taskId, findTask(chart, task.parentId).parentId);
};

export const removeTask = (chart, taskId) => {
  const removed = new Set([taskId, ...indexTasks(chart.tasks).descendantIdsOf(taskId)]);
  return withoutStaleBends({
    ...chart,
    tasks: chart.tasks
      .filter((task) => !removed.has(task.id))
      .map((task) => ({
        ...task,
        dependsOn: task.dependsOn.filter((predecessorId) => !removed.has(predecessorId)),
      })),
  });
};

export const MOVE_UP = -1;
export const MOVE_DOWN = 1;
const MOVE_STEPS = Object.freeze([MOVE_UP, MOVE_DOWN]);
const AFTER_NEXT_SIBLING = 2;

const endOfSiblings = (tasks, phaseId, parentId) => {
  if (parentId !== null) return lastIndexOfSubtree({ tasks }, parentId) + 1;
  const lastInPhase = tasks.findLastIndex((task) => task.phaseId === phaseId);
  return lastInPhase < 0 ? tasks.length : lastInPhase + 1;
};

const siblingIds = (tasks, phaseId, parentId) =>
  tasks.filter((task) => task.phaseId === phaseId && task.parentId === parentId).map((task) => task.id);

const sameIds = (left, right) => left.length === right.length && left.every((id, index) => id === right[index]);

const assertNoLoop = (chart) => {
  if (hasDependencyCycle(chart.tasks)) throw new ChartEditError('That move would make the links loop');
  return chart;
};

export const placeTask = (chart, taskId, { phaseId, parentId, beforeTaskId }) => {
  const task = requireTask(chart, taskId);
  if (!chart.phases.some((phase) => phase.id === phaseId)) {
    throw new ChartEditError(`No group "${phaseId}"`);
  }
  const subtree = new Set([taskId, ...indexTasks(chart.tasks).descendantIdsOf(taskId)]);
  if (parentId !== null) {
    const parent = requireTask(chart, parentId);
    if (subtree.has(parentId)) throw new ChartEditError('A task cannot be placed inside itself');
    if (parent.phaseId !== phaseId) throw new ChartEditError('A subtask stays in its parent task’s group');
  }
  if (beforeTaskId !== null) {
    const before = requireTask(chart, beforeTaskId);
    if (subtree.has(beforeTaskId)) return chart;
    if (before.phaseId !== phaseId || before.parentId !== parentId) {
      throw new ChartEditError('A task can only be placed beside its new siblings');
    }
  }
  const prepared = parentId === null ? chart.tasks : asSummaryParent(chart, parentId);
  const moved = prepared
    .filter((candidate) => subtree.has(candidate.id))
    .map((candidate) =>
      candidate.id === taskId ? { ...candidate, phaseId, parentId } : { ...candidate, phaseId },
    );
  const remaining = prepared.filter((candidate) => !subtree.has(candidate.id));
  const insertIndex =
    beforeTaskId === null
      ? endOfSiblings(remaining, phaseId, parentId)
      : remaining.findIndex((candidate) => candidate.id === beforeTaskId);
  const tasks = [...remaining];
  tasks.splice(insertIndex, 0, ...moved);
  const unchanged =
    task.phaseId === phaseId &&
    task.parentId === parentId &&
    sameIds(siblingIds(tasks, phaseId, parentId), siblingIds(chart.tasks, phaseId, parentId));
  return unchanged ? chart : assertNoLoop(assertNoLinksWithinBranch({ ...chart, tasks }));
};

export const moveTarget = (chart, taskId, step) => {
  if (!MOVE_STEPS.includes(step)) throw new RangeError(`A move step is ${MOVE_UP} or ${MOVE_DOWN}`);
  const task = findTask(chart, taskId);
  if (!task) return null;
  const siblings = siblingsOf(chart, task);
  const index = siblings.indexOf(task);
  const here = { phaseId: task.phaseId, parentId: task.parentId };
  if (step === MOVE_UP && index > 0) return { ...here, beforeTaskId: siblings[index - 1].id };
  if (step === MOVE_DOWN && index < siblings.length - 1) {
    return { ...here, beforeTaskId: siblings[index + AFTER_NEXT_SIBLING]?.id ?? null };
  }
  if (task.parentId !== null) return null;
  const neighbour = chart.phases[chart.phases.findIndex((phase) => phase.id === task.phaseId) + step];
  if (!neighbour) return null;
  if (step === MOVE_UP) return { phaseId: neighbour.id, parentId: null, beforeTaskId: null };
  const first = chart.tasks.find((candidate) => candidate.phaseId === neighbour.id && candidate.parentId === null);
  return { phaseId: neighbour.id, parentId: null, beforeTaskId: first?.id ?? null };
};

export const moveTask = (chart, taskId, step) => {
  const target = moveTarget(chart, taskId, step);
  return target ? placeTask(chart, taskId, target) : chart;
};

export const addDependency = (chart, taskId, predecessorId) => {
  if (!canDependOn(chart.tasks, taskId, predecessorId)) {
    throw new ChartEditError('That link would repeat, create a loop, or join a task to its own parent');
  }
  return updateTask(chart, taskId, {
    dependsOn: [...findTask(chart, taskId).dependsOn, predecessorId],
  });
};

export const removeDependency = (chart, taskId, predecessorId) =>
  withoutStaleBends(
    updateTask(chart, taskId, {
      dependsOn: requireTask(chart, taskId).dependsOn.filter((id) => id !== predecessorId),
    }),
  );
