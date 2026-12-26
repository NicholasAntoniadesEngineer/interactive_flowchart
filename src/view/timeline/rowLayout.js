import { indexTasks } from '../../domain/hierarchy.js';

const taskRows = (index, taskIds, phase, collapsedIds, depth) =>
  taskIds.flatMap((taskId) => {
    const task = index.byId.get(taskId);
    const hasChildren = index.hasChildren(taskId);
    const collapsed = hasChildren && collapsedIds.has(taskId);
    const row = { kind: 'task', id: taskId, task, phase, depth, hasChildren, collapsed };
    return collapsed || !hasChildren
      ? [row]
      : [row, ...taskRows(index, index.childIdsOf(taskId), phase, collapsedIds, depth + 1)];
  });

export const buildRows = (chart, collapsedIds, rowHeight) => {
  const index = indexTasks(chart.tasks);
  const rows = chart.phases.flatMap((phase) => {
    const collapsed = collapsedIds.has(phase.id);
    const phaseRow = { kind: 'phase', id: phase.id, phase, depth: 0, hasChildren: true, collapsed };
    return collapsed
      ? [phaseRow]
      : [phaseRow, ...taskRows(index, index.rootIdsOf(phase.id), phase, collapsedIds, 0)];
  });
  let gapAbove = 0;
  return rows.map((row, position) => {
    if (row.kind === 'phase') gapAbove += row.phase.gapRows;
    return { ...row, index: position, top: (position + gapAbove) * rowHeight, height: rowHeight };
  });
};

export const rowsHeight = (rows) => {
  const last = rows.at(-1);
  return last ? last.top + last.height : 0;
};

export const revealScrollTop = ({ row, scrollTop, viewportHeight, headerHeight, paddingEnd }) => {
  const rowBottom = headerHeight + row.top + row.height;
  if (row.top < scrollTop) return row.top;
  const visibleBottom = scrollTop + viewportHeight - paddingEnd;
  if (rowBottom <= visibleBottom) return scrollTop;
  return Math.min(row.top, rowBottom - viewportHeight + paddingEnd);
};

export const groupSpans = (rows) =>
  rows.flatMap((row, position) => {
    if (row.kind !== 'phase') return [];
    const next = rows.findIndex((candidate, at) => at > position && candidate.kind === 'phase');
    const last = rows[next === -1 ? rows.length - 1 : next - 1];
    return [{ row, top: row.top, height: last.top + last.height - row.top }];
  });
