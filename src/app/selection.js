import { findPhase, findTask } from '../domain/chart.js';

export const taskSelection = (taskIds, anchorId = taskIds.at(-1) ?? null) => {
  const ids = [...new Set(taskIds)];
  if (ids.length === 0) return null;
  return Object.freeze({ kind: 'tasks', ids, anchorId: ids.includes(anchorId) ? anchorId : ids.at(-1) });
};

export const phaseSelection = (phaseId) => Object.freeze({ kind: 'phase', id: phaseId });

export const selectedTaskIds = (selection) => (selection?.kind === 'tasks' ? selection.ids : []);

export const anchorTaskId = (selection) => (selection?.kind === 'tasks' ? selection.anchorId : null);

const rangeBetween = (visibleTaskIds, fromId, toId) => {
  const from = visibleTaskIds.indexOf(fromId);
  const to = visibleTaskIds.indexOf(toId);
  if (from < 0 || to < 0) return [toId];
  return visibleTaskIds.slice(Math.min(from, to), Math.max(from, to) + 1);
};

export const extendTaskSelection = (selection, taskId, { extend, range }, visibleTaskIds) => {
  const current = selectedTaskIds(selection);
  const anchorId = anchorTaskId(selection);
  if (range && anchorId) {
    const span = rangeBetween(visibleTaskIds, anchorId, taskId);
    return taskSelection(extend ? [...current, ...span] : span, anchorId);
  }
  if (extend) {
    return current.includes(taskId)
      ? taskSelection(current.filter((id) => id !== taskId), anchorId)
      : taskSelection([...current, taskId], taskId);
  }
  return taskSelection([taskId]);
};

export const mergeTaskSelection = (selection, taskIds, extend) =>
  taskSelection(extend ? [...selectedTaskIds(selection), ...taskIds] : taskIds);

export const pruneSelection = (selection, chart) => {
  if (selection?.kind === 'phase') return findPhase(chart, selection.id) ? selection : null;
  if (selection?.kind === 'tasks') {
    return taskSelection(
      selection.ids.filter((taskId) => findTask(chart, taskId)),
      selection.anchorId,
    );
  }
  return null;
};

export const selectionRow = (selection) => {
  if (selection?.kind === 'phase') return { kind: 'phase', id: selection.id };
  if (selection?.kind === 'tasks') return { kind: 'task', id: selection.anchorId };
  return null;
};

export const selectionForRow = (row) =>
  row.kind === 'phase' ? phaseSelection(row.id) : taskSelection([row.id]);
