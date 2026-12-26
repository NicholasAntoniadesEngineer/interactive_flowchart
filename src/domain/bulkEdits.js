import { isoFromDay } from './calendar.js';
import { removeTask, updateTask } from './chartEdits.js';
import { successorMap } from './dependencyGraph.js';
import { indexTasks, leafDependencyGraph } from './hierarchy.js';
import { scheduleChart } from './schedule.js';

export const updateTasks = (chart, taskIds, patch) =>
  taskIds.reduce((current, taskId) => updateTask(current, taskId, patch), chart);

export const removeTasks = (chart, taskIds) =>
  taskIds.reduce((current, taskId) => removeTask(current, taskId), chart);

const leafStarts = (schedule) =>
  [...schedule.tasks.values()].filter((span) => !span.summary).map((span) => span.start);

const followersOf = (chart, movingIds) => {
  const index = indexTasks(chart.tasks);
  const successors = successorMap(leafDependencyGraph(chart.tasks));
  const reached = new Set(movingIds.flatMap((taskId) => [taskId, ...index.leafIdsOf(taskId)]));
  const pending = [...reached];
  while (pending.length > 0) {
    for (const successorId of successors.get(pending.pop()) ?? []) {
      if (reached.has(successorId)) continue;
      reached.add(successorId);
      pending.push(successorId);
    }
  }
  return reached;
};

const holdStill = (chart, schedule, movingIds) => {
  const moving = followersOf(chart, movingIds);
  const drifted = (current) => {
    const after = scheduleChart(current);
    return current.tasks
      .filter((task) => !moving.has(task.id) && !after.tasks.get(task.id).summary)
      .filter((task) => after.tasks.get(task.id).start !== schedule.tasks.get(task.id).start)
      .toSorted((left, right) => schedule.tasks.get(left.id).start - schedule.tasks.get(right.id).start);
  };
  let current = chart;
  for (let next = drifted(current)[0]; next; next = drifted(current)[0]) {
    current = updateTask(current, next.id, { startNoEarlierThan: isoFromDay(schedule.tasks.get(next.id).start) });
  }
  return current;
};

export const startAtEarliestTask = (chart) => {
  const schedule = scheduleChart(chart);
  const starts = leafStarts(schedule);
  if (starts.length === 0) return chart;
  const earliest = Math.min(...starts);
  return earliest === schedule.projectStart ? chart : { ...chart, projectStart: isoFromDay(earliest) };
};

export const shiftTasks = (chart, taskIds, dayDelta) => {
  const schedule = scheduleChart(chart);
  const targets = new Map(
    taskIds.map((taskId) => [taskId, schedule.calendar.snapForward(schedule.tasks.get(taskId).start + dayDelta)]),
  );
  const lowest = Math.min(...targets.values());
  const opened =
    lowest < schedule.projectStart
      ? holdStill({ ...chart, projectStart: isoFromDay(lowest) }, schedule, taskIds)
      : chart;
  const shifted = taskIds.reduce(
    (current, taskId) => updateTask(current, taskId, { startNoEarlierThan: isoFromDay(targets.get(taskId)) }),
    opened,
  );
  return startAtEarliestTask(shifted);
};

export const clearPins = (chart, taskIds) => updateTasks(chart, taskIds, { startNoEarlierThan: null });
