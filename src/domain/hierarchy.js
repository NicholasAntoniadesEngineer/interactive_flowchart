export const indexTasks = (tasks) => {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const children = new Map();
  for (const task of tasks) {
    const siblings = children.get(task.parentId) ?? [];
    siblings.push(task.id);
    children.set(task.parentId, siblings);
  }
  const childIdsOf = (taskId) => children.get(taskId) ?? [];
  const hasChildren = (taskId) => childIdsOf(taskId).length > 0;
  const ancestorIdsOf = (taskId) => {
    const ancestors = [];
    for (let parentId = byId.get(taskId)?.parentId; parentId; parentId = byId.get(parentId)?.parentId) {
      if (ancestors.includes(parentId)) break;
      ancestors.push(parentId);
    }
    return ancestors;
  };
  const descendantIdsOf = (taskId) =>
    childIdsOf(taskId).flatMap((childId) => [childId, ...descendantIdsOf(childId)]);
  const leafIdsOf = (taskId) =>
    hasChildren(taskId) ? childIdsOf(taskId).flatMap((childId) => leafIdsOf(childId)) : [taskId];
  return Object.freeze({
    byId,
    childIdsOf,
    hasChildren,
    ancestorIdsOf,
    descendantIdsOf,
    leafIdsOf,
    rootIdsOf: (phaseId) =>
      childIdsOf(null).filter((taskId) => byId.get(taskId).phaseId === phaseId),
    isRelated: (leftId, rightId) =>
      ancestorIdsOf(leftId).includes(rightId) || ancestorIdsOf(rightId).includes(leftId),
  });
};

export const leafDependencyGraph = (tasks) => {
  const index = indexTasks(tasks);
  return tasks
    .filter((task) => !index.hasChildren(task.id))
    .map((leaf) => {
      const owners = [leaf, ...index.ancestorIdsOf(leaf.id).map((id) => index.byId.get(id))];
      const predecessorLeaves = owners.flatMap((owner) =>
        owner.dependsOn.flatMap((predecessorId) => index.leafIdsOf(predecessorId)),
      );
      const pins = owners.map((owner) => owner.startNoEarlierThan).filter(Boolean);
      return { id: leaf.id, task: leaf, dependsOn: [...new Set(predecessorLeaves)], pins };
    });
};
