import { linkRouteOf } from '../../domain/chartEdits.js';
import { half, taskGeometry } from './barGeometry.js';
import { routeDependency, routeHandles } from './dependencyRoute.js';

export const linkKey = (predecessorId, successorId) => `${predecessorId}>${successorId}`;

const rowGeometry = ({ schedule, scale, sizes }, row) =>
  taskGeometry({ task: row.task, span: schedule.tasks.get(row.id), row, scale, sizes });

export const linkGeometry = ({ rows, schedule, scale, sizes }, predecessorId, successorId) => {
  const predecessorRow = rows.find((row) => row.kind === 'task' && row.id === predecessorId);
  const successorRow = rows.find((row) => row.kind === 'task' && row.id === successorId);
  if (!predecessorRow || !successorRow) return null;
  const from = rowGeometry({ schedule, scale, sizes }, predecessorRow);
  const to = rowGeometry({ schedule, scale, sizes }, successorRow);
  return Object.freeze({
    fromX: from.right,
    fromY: from.centerY,
    toX: to.left,
    toY: to.centerY,
    stub: sizes.dependencyStub,
    laneOffset: half(successorRow.height),
    dayWidth: scale.level.pixelsPerDay,
  });
};

export const dependencyLinks = ({ chart, rows, schedule, scale, sizes, showCritical }) => {
  const taskRows = new Map(rows.filter((row) => row.kind === 'task').map((row) => [row.id, row]));
  const links = [];
  for (const row of taskRows.values()) {
    for (const predecessorId of row.task.dependsOn) {
      const predecessorRow = taskRows.get(predecessorId);
      if (!predecessorRow) continue;
      const geometry = linkGeometry({ rows, schedule, scale, sizes }, predecessorId, row.id);
      const points = linkRouteOf(chart, predecessorId, row.id);
      links.push({
        key: linkKey(predecessorId, row.id),
        predecessorId,
        successorId: row.id,
        predecessorName: predecessorRow.task.name,
        successorName: row.task.name,
        custom: points !== null,
        handles: points === null ? [] : routeHandles(geometry, points),
        path: routeDependency(geometry, points),
        critical:
          showCritical &&
          schedule.tasks.get(predecessorId).critical &&
          schedule.tasks.get(row.id).critical,
      });
    }
  }
  return links;
};

const touches = (link, focusIds) => focusIds.has(link.predecessorId) || focusIds.has(link.successorId);

export const linkLayers = (links, { compact, focusIds }) =>
  compact
    ? Object.freeze({
        under: links.filter((link) => link.critical && !touches(link, focusIds)),
        over: links.filter((link) => touches(link, focusIds)),
      })
    : Object.freeze({ under: links, over: [] });
