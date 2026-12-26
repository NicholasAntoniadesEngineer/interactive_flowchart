import { indexTasks } from '../domain/hierarchy.js';

export const collapsibleIds = (chart) => {
  const index = indexTasks(chart.tasks);
  return [
    ...chart.phases.map((phase) => phase.id),
    ...chart.tasks.filter((task) => index.hasChildren(task.id)).map((task) => task.id),
  ];
};

export const requireCollapsibleIds = (chart, ids) => {
  if (!Array.isArray(ids)) throw new TypeError('Collapsed ids must be an array');
  const allowed = new Set(collapsibleIds(chart));
  const unknown = ids.find((id) => !allowed.has(id));
  if (unknown !== undefined) throw new RangeError(`"${unknown}" is not a group or a task with subtasks`);
  return new Set(ids);
};

export const collapsedAfterReveal = (chart, collapsedIds, taskId) => {
  const index = indexTasks(chart.tasks);
  const task = index.byId.get(taskId);
  if (!task) throw new RangeError(`Unknown task "${taskId}"`);
  const hiding = new Set([task.phaseId, ...index.ancestorIdsOf(taskId)]);
  return [...collapsedIds].filter((id) => !hiding.has(id));
};
