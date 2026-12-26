import { shiftTasks } from '../../domain/bulkEdits.js';
import { indexTasks } from '../../domain/hierarchy.js';
import { scheduleChart } from '../../domain/schedule.js';

export const moveTargets = (chart, taskIds) => {
  const index = indexTasks(chart.tasks);
  const subtree = new Set(
    taskIds
      .filter((taskId) => index.byId.has(taskId))
      .flatMap((taskId) => [taskId, ...index.descendantIdsOf(taskId)]),
  );
  const leafIds = [...subtree].filter((taskId) => !index.hasChildren(taskId));
  const pinnedSummaryIds = [...subtree].filter(
    (taskId) => index.hasChildren(taskId) && index.byId.get(taskId).startNoEarlierThan,
  );
  return Object.freeze({ leafIds, shiftIds: [...leafIds, ...pinnedSummaryIds] });
};

const requestedStart = (schedule, taskId, dayDelta) =>
  schedule.calendar.snapForward(schedule.tasks.get(taskId).start + dayDelta);

const shortfall = ({ before, after, leafIds, dayDelta }) =>
  Math.max(
    0,
    ...leafIds.map((taskId) => after.tasks.get(taskId).start - requestedStart(before, taskId, dayDelta)),
  );

const settle = ({ chart, before, targets, dayDelta }) => {
  const after = scheduleChart(shiftTasks(chart, targets.shiftIds, dayDelta));
  const excess =
    dayDelta < 0 ? shortfall({ before, after, leafIds: targets.leafIds, dayDelta }) : 0;
  return excess === 0
    ? { dayDelta, after }
    : settle({ chart, before, targets, dayDelta: Math.min(0, dayDelta + excess) });
};

export const planMove = ({ chart, schedule, taskIds, dayDelta }) => {
  const targets = moveTargets(chart, taskIds);
  const settled = settle({ chart, before: schedule, targets, dayDelta });
  const startChanged = (taskId) =>
    settled.after.tasks.get(taskId).start !== schedule.tasks.get(taskId).start;
  return Object.freeze({
    ...targets,
    dayDelta: settled.dayDelta,
    limited: settled.dayDelta > dayDelta,
    schedule: settled.after,
    shiftedIds: chart.tasks.map((task) => task.id).filter(startChanged),
    moved: targets.leafIds.some(startChanged),
  });
};

export const moveLabel = (count) => (count === 1 ? 'Move task' : `Move ${count} tasks`);
