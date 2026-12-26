import { ChartEditError, arrangePhase, placeTask } from '../domain/chartEdits.js';
import { indexTasks } from '../domain/hierarchy.js';
import { groupSpans } from './timeline/rowLayout.js';

const HALF = 2;
const TOP_LEVEL = 0;
const CHILD_STEP = 1;

export const DROP_STATES = Object.freeze({
  valid: 'valid',
  blocked: 'blocked',
});

const rowAt = (rows, y) => rows.find((row) => y < row.top + row.height) ?? rows.at(-1);

const firstOutside = (tasks, excluded) => tasks.find((task) => !excluded.has(task.id))?.id ?? null;

const childrenOf = (chart, phaseId, parentId) =>
  chart.tasks.filter((task) => task.phaseId === phaseId && task.parentId === parentId);

const nextSiblingOutside = (chart, task, excluded) => {
  const siblings = childrenOf(chart, task.phaseId, task.parentId);
  return firstOutside(siblings.slice(siblings.indexOf(task) + 1), excluded);
};

const placementOf = (chart, rows, y, excluded) => {
  const row = rowAt(rows, y);
  const upper = y < row.top + row.height / HALF;
  const below = row.top + row.height;
  if (row.kind === 'phase') {
    const previous = rows.slice(0, rows.indexOf(row)).findLast((candidate) => candidate.kind === 'phase');
    if (upper && previous) {
      return {
        target: { phaseId: previous.id, parentId: null, beforeTaskId: null },
        top: row.top,
        depth: TOP_LEVEL,
      };
    }
    return {
      target: {
        phaseId: row.id,
        parentId: null,
        beforeTaskId: firstOutside(childrenOf(chart, row.id, null), excluded),
      },
      top: below,
      depth: TOP_LEVEL,
    };
  }
  if (excluded.has(row.id)) return null;
  const { task } = row;
  if (upper) {
    return {
      target: {
        phaseId: task.phaseId,
        parentId: task.parentId,
        beforeTaskId: task.id,
      },
      top: row.top,
      depth: row.depth,
    };
  }
  if (row.hasChildren && !row.collapsed) {
    return {
      target: {
        phaseId: task.phaseId,
        parentId: task.id,
        beforeTaskId: firstOutside(childrenOf(chart, task.phaseId, task.id), excluded),
      },
      top: below,
      depth: row.depth + CHILD_STEP,
    };
  }
  return {
    target: {
      phaseId: task.phaseId,
      parentId: task.parentId,
      beforeTaskId: nextSiblingOutside(chart, task, excluded),
    },
    top: below,
    depth: row.depth,
  };
};

const stateOf = (chart, taskId, target) => {
  try {
    return placeTask(chart, taskId, target) === chart ? null : DROP_STATES.valid;
  } catch (error) {
    if (error instanceof ChartEditError) return DROP_STATES.blocked;
    throw error;
  }
};

export const dropPlacementAt = ({ chart, rows, y, taskId }) => {
  if (rows.length === 0) return null;
  if (isEmptySlot(rows, y)) return newGroupDrop(chart, rows, y, taskId);
  const excluded = new Set([taskId, ...indexTasks(chart.tasks).descendantIdsOf(taskId)]);
  const placement = placementOf(chart, rows, y, excluded);
  if (!placement) return null;
  const state = stateOf(chart, taskId, placement.target);
  return state ? { ...placement, state } : null;
};

const blocksOf = (rows, rowHeight) =>
  groupSpans(rows).map((span) => ({
    id: span.row.id,
    start: Math.round(span.top / rowHeight),
    end: Math.round((span.top + span.height) / rowHeight),
  }));

const isEmptySlot = (rows, y) => {
  if (y < 0) return false;
  const row = rows.find((candidate) => y < candidate.top + candidate.height);
  return !row || y < row.top;
};

const slotLayout = ({ rows, y, movingId, size, snapInside }) => {
  const rowHeight = rows[0].height;
  const others = blocksOf(rows, rowHeight).filter((block) => block.id !== movingId);
  const slot = Math.max(0, Math.floor(y / rowHeight));
  const inside = snapInside ? others.find((block) => slot >= block.start && slot < block.end) : undefined;
  const desired = inside ? (slot < (inside.start + inside.end) / HALF ? inside.start : inside.end) : slot;
  const beforeIndex =
    inside && desired === inside.start
      ? others.indexOf(inside)
      : others.findIndex((block) => block.start >= desired && block !== inside);
  const order = [...others];
  order.splice(beforeIndex === -1 ? order.length : beforeIndex, 0, {
    id: movingId,
    start: desired,
    end: desired + size,
  });
  const gaps = {};
  let cursor = 0;
  let placedTop = 0;
  for (const block of order) {
    const start = Math.max(cursor, block.start);
    gaps[block.id] = start - cursor;
    if (block.id === movingId) placedTop = start;
    cursor = start + (block.end - block.start);
  }
  const beforePhaseId = order[order.findIndex((block) => block.id === movingId) + 1]?.id ?? null;
  return { beforePhaseId, gaps, top: placedTop * rowHeight };
};

const NEW_GROUP_ID = 'new-group';
const GROUP_HEADER_ROWS = 1;
const TASK_ROWS = 1;

const newGroupDrop = (chart, rows, y, taskId) => {
  const subtree = indexTasks(chart.tasks).descendantIdsOf(taskId);
  const size = GROUP_HEADER_ROWS + TASK_ROWS + subtree.length;
  const layout = slotLayout({ rows, y, movingId: NEW_GROUP_ID, size, snapInside: false });
  return {
    target: {
      newGroup: {
        beforePhaseId: layout.beforePhaseId,
        gapRows: layout.gaps[NEW_GROUP_ID],
        gaps: Object.fromEntries(Object.entries(layout.gaps).filter(([id]) => id !== NEW_GROUP_ID)),
      },
    },
    top: layout.top,
    depth: TOP_LEVEL,
    state: DROP_STATES.valid,
  };
};

export const phaseDropAt = ({ chart, rows, y, phaseId }) => {
  if (rows.length === 0) return null;
  const rowHeight = rows[0].height;
  const dragged = blocksOf(rows, rowHeight).find((block) => block.id === phaseId);
  if (!dragged) return null;
  const layout = slotLayout({
    rows,
    y,
    movingId: phaseId,
    size: dragged.end - dragged.start,
    snapInside: true,
  });
  const target = { beforePhaseId: layout.beforePhaseId, gaps: layout.gaps };
  if (arrangePhase(chart, phaseId, target) === chart) return null;
  return { target, top: layout.top, depth: TOP_LEVEL, state: DROP_STATES.valid };
};
