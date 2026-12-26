import { indexTasks, leafDependencyGraph } from './hierarchy.js';

export class DependencyCycleError extends Error {
  constructor(taskIds) {
    super(`Dependency cycle between: ${taskIds.join(', ')}`);
    this.name = 'DependencyCycleError';
    this.taskIds = taskIds;
  }
}

export const successorMap = (nodes) => {
  const successors = new Map(nodes.map((node) => [node.id, []]));
  for (const node of nodes) {
    for (const predecessorId of node.dependsOn) {
      successors.get(predecessorId)?.push(node.id);
    }
  }
  return successors;
};

export const topologicalOrder = (nodes) => {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const pending = new Map(nodes.map((node) => [node.id, node.dependsOn.length]));
  const successors = successorMap(nodes);
  const ready = nodes.filter((node) => node.dependsOn.length === 0).map((node) => node.id);
  const ordered = [];
  while (ready.length > 0) {
    const nodeId = ready.shift();
    ordered.push(byId.get(nodeId));
    for (const successorId of successors.get(nodeId)) {
      const remaining = pending.get(successorId) - 1;
      pending.set(successorId, remaining);
      if (remaining === 0) ready.push(successorId);
    }
  }
  if (ordered.length !== nodes.length) {
    const stuck = [...pending].filter(([, remaining]) => remaining > 0).map(([id]) => id);
    throw new DependencyCycleError(stuck);
  }
  return ordered;
};

export const hasDependencyCycle = (tasks) => {
  try {
    topologicalOrder(leafDependencyGraph(tasks));
    return false;
  } catch (error) {
    if (error instanceof DependencyCycleError) return true;
    throw error;
  }
};

export const canDependOn = (tasks, taskId, predecessorId) => {
  if (taskId === predecessorId) return false;
  const task = tasks.find((candidate) => candidate.id === taskId);
  if (!task || task.dependsOn.includes(predecessorId)) return false;
  if (indexTasks(tasks).isRelated(taskId, predecessorId)) return false;
  const proposed = tasks.map((candidate) =>
    candidate.id === taskId
      ? { ...candidate, dependsOn: [...candidate.dependsOn, predecessorId] }
      : candidate,
  );
  return !hasDependencyCycle(proposed);
};
