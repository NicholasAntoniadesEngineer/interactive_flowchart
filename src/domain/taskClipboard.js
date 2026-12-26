import { createTask, findTask } from './chart.js';
import { ChartEditError } from './chartEdits.js';
import { indexTasks } from './hierarchy.js';

const LINE_BREAK = /\r\n|\r|\n/;
const INDENT_PATTERN = /^[\t ]*/;
const CELL_SEPARATOR = '\t';
const INDENT_UNIT = '\t';
const SPACES_PER_LEVEL = 2;
const TEXT_LINE_END = '\n';

const rootIdsOf = (chart, taskIds) => {
  const index = indexTasks(chart.tasks);
  const chosen = new Set(taskIds);
  return chart.tasks
    .filter((task) => chosen.has(task.id))
    .filter((task) => !index.ancestorIdsOf(task.id).some((ancestorId) => chosen.has(ancestorId)))
    .map((task) => task.id);
};

const depthWithin = (byId, task) => {
  let depth = 0;
  for (let parentId = task.parentId; parentId !== null; parentId = byId.get(parentId)?.parentId ?? null) {
    depth += 1;
  }
  return depth;
};

const clipText = (tasks) => {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return tasks.map((task) => `${INDENT_UNIT.repeat(depthWithin(byId, task))}${task.name}`).join(TEXT_LINE_END);
};

export const copyTasks = (chart, taskIds) => {
  for (const taskId of taskIds) {
    if (!findTask(chart, taskId)) throw new ChartEditError(`No task "${taskId}"`);
  }
  const index = indexTasks(chart.tasks);
  const rootIds = rootIdsOf(chart, taskIds);
  if (rootIds.length === 0) throw new ChartEditError('Select a task to copy');
  const roots = new Set(rootIds);
  const kept = new Set(rootIds.flatMap((rootId) => [rootId, ...index.descendantIdsOf(rootId)]));
  const tasks = chart.tasks
    .filter((task) => kept.has(task.id))
    .map((task) => ({
      ...task,
      parentId: roots.has(task.id) ? null : task.parentId,
      dependsOn: task.dependsOn.filter((predecessorId) => kept.has(predecessorId)),
    }));
  const linkBends = Object.fromEntries(
    Object.entries(chart.linkBends)
      .filter(([successorId]) => kept.has(successorId))
      .map(([successorId, bends]) => [
        successorId,
        Object.fromEntries(Object.entries(bends).filter(([predecessorId]) => kept.has(predecessorId))),
      ])
      .filter(([, bends]) => Object.keys(bends).length > 0),
  );
  return Object.freeze({ tasks, linkBends, rootCount: rootIds.length, text: clipText(tasks) });
};

const indentLevel = (indent) => {
  const tabs = [...indent].filter((character) => character === INDENT_UNIT).length;
  return tabs + Math.floor((indent.length - tabs) / SPACES_PER_LEVEL);
};

export const tasksFromText = (text) => {
  const lines = text
    .split(LINE_BREAK)
    .map((line) => ({ level: indentLevel(line.match(INDENT_PATTERN)[0]), name: line.trimStart().split(CELL_SEPARATOR)[0].trim() }))
    .filter((line) => line.name !== '');
  if (lines.length === 0) return null;
  const parents = [];
  const tasks = lines.map((line) => {
    const level = Math.min(line.level, parents.length);
    parents.length = level;
    const task = createTask({ phaseId: null, name: line.name, parentId: parents.at(-1) ?? null });
    parents.push(task.id);
    return task;
  });
  return Object.freeze({
    tasks,
    linkBends: {},
    rootCount: tasks.filter((task) => task.parentId === null).length,
    text: clipText(tasks),
  });
};

const remapBends = (linkBends, idFor) =>
  Object.fromEntries(
    Object.entries(linkBends).map(([successorId, bends]) => [
      idFor(successorId),
      Object.fromEntries(Object.entries(bends).map(([predecessorId, share]) => [idFor(predecessorId), share])),
    ]),
  );

const placementOf = (chart, target) => {
  if (target.afterTaskId) {
    const anchor = findTask(chart, target.afterTaskId);
    if (!anchor) throw new ChartEditError(`No task "${target.afterTaskId}"`);
    const subtree = new Set([anchor.id, ...indexTasks(chart.tasks).descendantIdsOf(anchor.id)]);
    return {
      phaseId: anchor.phaseId,
      parentId: anchor.parentId,
      at: chart.tasks.findLastIndex((task) => subtree.has(task.id)) + 1,
    };
  }
  if (!chart.phases.some((phase) => phase.id === target.phaseId)) {
    throw new ChartEditError(`No group "${target.phaseId}"`);
  }
  const lastInPhase = chart.tasks.findLastIndex((task) => task.phaseId === target.phaseId);
  return { phaseId: target.phaseId, parentId: null, at: lastInPhase < 0 ? chart.tasks.length : lastInPhase + 1 };
};

export const pasteTasks = (chart, clip, target, newId) => {
  const { phaseId, parentId, at } = placementOf(chart, target);
  const ids = new Map(clip.tasks.map((task) => [task.id, newId('task')]));
  const idFor = (id) => ids.get(id);
  const pasted = clip.tasks.map((task) => ({
    ...task,
    id: idFor(task.id),
    phaseId,
    parentId: task.parentId === null ? parentId : idFor(task.parentId),
    dependsOn: task.dependsOn.map(idFor),
  }));
  const tasks = [...chart.tasks];
  tasks.splice(at, 0, ...pasted);
  return {
    chart: { ...chart, tasks, linkBends: { ...chart.linkBends, ...remapBends(clip.linkBends, idFor) } },
    rootIds: pasted.filter((task) => task.parentId === parentId).map((task) => task.id),
  };
};
