import { SNAP_ON } from '../../app/settings.js';
import { shiftTasks } from '../../domain/bulkEdits.js';
import { addDependency, arrangePhase, linkRouteOf, setLinkRoute, updateTask } from '../../domain/chartEdits.js';
import { canDependOn } from '../../domain/dependencyGraph.js';
import { findTask } from '../../domain/chart.js';
import { svg } from '../dom.js';
import { formatFullDate, formatWorkdays } from '../format.js';
import { DROP_STATES, dropPlacementAt, phaseDropAt } from '../rowDrop.js';
import { rowAtOffset, rowCenter } from './barGeometry.js';
import { linkGeometry } from './dependencyModel.js';
import {
  autoRoute,
  dragHandle,
  dragSegment,
  handleAt,
  pathLines,
  routeDependency,
  routeHandles,
  segmentAt,
  simplifyRoute,
  snapTo,
} from './dependencyRoute.js';
import { moveMessage, resizeMessage } from './dragFeedback.js';
import { hideReadout, showReadout } from './dragReadout.js';
import { dayShift, resizedDuration } from './dragMath.js';
import { clampPoint, idsInRect, marqueeRect, taskBoxes } from './marquee.js';
import { moveLabel, planMove } from './multiMove.js';
import { rowsHeight } from './rowLayout.js';

const TASK_SELECTOR = '[data-task-id]';
const DRAGGING_CLASS = 'timeline-bar--dragging';
const MARKED_CLASS = 'timeline-bar--marked';
const TARGET_CLASS = 'timeline-bar--link-target';
const INVALID_CLASS = 'timeline-bar--link-invalid';

const HOST_CLASSES = Object.freeze({
  move: 'timeline-body--moving',
  resize: 'timeline-body--resizing',
  link: 'timeline-body--linking',
  marquee: 'timeline-body--selecting',
  reorder: 'timeline-body--reordering',
  regroup: 'timeline-body--reordering',
  bend: 'timeline-body--bending',
});
const LINK_PATH_SELECTOR = 'path';
const LINK_HANDLE_SELECTOR = 'circle';
const OTHER_LINK_PATHS_SELECTOR = '.timeline-link-path';
const DROP_LINE_CLASS = 'timeline-drop-line';
const HIDDEN = 'hidden';
const VISIBLE = 'visible';
const HOST_INVALID_CLASS = 'timeline-body--link-invalid';

const markHost = (frame, mode, active) => frame.host.classList.toggle(HOST_CLASSES[mode], active);

const unmarkLinkTarget = (gesture, frame) => {
  gesture.target?.classList.remove(TARGET_CLASS, INVALID_CLASS);
  frame.host.classList.remove(HOST_INVALID_CLASS);
};

const clearLinkTarget = (gesture, frame) => {
  unmarkLinkTarget(gesture, frame);
  gesture.target = null;
  gesture.targetId = null;
  gesture.valid = false;
};

const linkTargetAt = (gesture, frame, pointer) => {
  const element = document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest(TASK_SELECTOR);
  if (!element || !frame.canvas.contains(element) || element === gesture.element) return null;
  return element;
};

const barElements = (frame) =>
  new Map(
    [...frame.canvas.querySelectorAll(TASK_SELECTOR)].map((element) => [element.dataset.taskId, element]),
  );

const draggedIds = (gesture, frame) => {
  const { selectedTaskIds } = frame.viewModel;
  return selectedTaskIds.has(gesture.taskId) && selectedTaskIds.size > 1
    ? [...selectedTaskIds]
    : [gesture.taskId];
};

const resetShifted = (gesture) => {
  for (const element of gesture.shifted) {
    element.classList.remove(DRAGGING_CLASS);
    element.removeAttribute('transform');
  }
  gesture.shifted = [];
};

const previewPlan = (gesture, frame) => {
  const { scale, schedule } = frame.viewModel;
  resetShifted(gesture);
  for (const taskId of gesture.plan.shiftedIds) {
    const element = gesture.elements.get(taskId);
    if (!element) continue;
    const shift = scale.x(gesture.plan.schedule.tasks.get(taskId).start) - scale.x(schedule.tasks.get(taskId).start);
    element.setAttribute('transform', `translate(${shift} 0)`);
    element.classList.add(DRAGGING_CLASS);
    gesture.shifted.push(element);
  }
};

const moveMode = {
  begin(gesture, frame) {
    gesture.ids = draggedIds(gesture, frame);
    gesture.elements = barElements(frame);
    gesture.shifted = [];
    gesture.dayDelta = null;
    gesture.plan = null;
    markHost(frame, 'move', true);
  },
  update(gesture, frame, pointer) {
    const { scale, schedule, chart } = frame.viewModel;
    const dayDelta = dayShift(pointer.deltaX, scale.level.pixelsPerDay);
    if (dayDelta !== gesture.dayDelta) {
      gesture.dayDelta = dayDelta;
      gesture.plan = planMove({ chart, schedule, taskIds: gesture.ids, dayDelta });
      previewPlan(gesture, frame);
    }
    const start = gesture.plan.schedule.tasks.get(gesture.taskId).start;
    const requested = gesture.span.start + gesture.plan.dayDelta;
    const skipped = !gesture.plan.limited && !schedule.calendar.isWorkday(requested);
    showReadout(frame.readout, {
      text: `${gesture.plan.limited ? 'Earliest start' : 'Start'} ${formatFullDate(start)}${skipped ? WEEKEND_NOTE : ''}`,
      x: gesture.geometry.left + scale.x(start) - scale.x(gesture.span.start),
      row: gesture.row,
    });
  },
  commit(gesture, actions) {
    const { plan, ids } = gesture;
    if (!plan?.moved) return;
    actions.edit(moveLabel(ids.length), (chart) => shiftTasks(chart, plan.shiftIds, plan.dayDelta));
  },
  message(gesture) {
    if (!gesture.plan?.moved) return null;
    return moveMessage({ count: gesture.ids.length, name: gesture.row.task.name, dayDelta: gesture.plan.dayDelta });
  },
  clear(gesture, frame) {
    resetShifted(gesture);
    markHost(frame, 'move', false);
  },
};

const resized = (gesture) => gesture.duration !== undefined && gesture.duration !== gesture.row.task.durationDays;

const resizeMode = {
  begin(gesture, frame) {
    gesture.element.classList.add(DRAGGING_CLASS);
    gesture.ghost = svg('rect', {
      class: 'timeline-ghost',
      style: { '--phase-color': gesture.row.phase.color },
      x: gesture.geometry.left,
      y: gesture.geometry.top,
      width: gesture.geometry.width,
      height: gesture.geometry.height,
      rx: frame.sizes.barRadius,
    });
    frame.overlay.append(gesture.ghost);
    markHost(frame, 'resize', true);
  },
  update(gesture, frame, pointer) {
    const { scale, schedule } = frame.viewModel;
    const { calendar } = schedule;
    const duration = resizedDuration({
      start: gesture.span.start,
      end: gesture.span.end,
      deltaX: pointer.deltaX,
      pixelsPerDay: scale.level.pixelsPerDay,
      calendar,
    });
    const end = calendar.advance(gesture.span.start, duration);
    gesture.duration = duration;
    gesture.ghost.setAttribute('width', String(scale.x(end) - gesture.geometry.left));
    showReadout(frame.readout, {
      text: `${formatWorkdays(duration)}, to ${formatFullDate(calendar.lastWorkdayBefore(end))}`,
      x: scale.x(end),
      row: gesture.row,
    });
  },
  commit(gesture, actions) {
    if (!resized(gesture)) return;
    const { taskId, duration } = gesture;
    actions.edit('Resize task', (chart) => updateTask(chart, taskId, { durationDays: duration }));
  },
  message(gesture) {
    return resized(gesture) ? resizeMessage({ name: gesture.row.task.name, duration: gesture.duration }) : null;
  },
  clear(gesture, frame) {
    gesture.element.classList.remove(DRAGGING_CLASS);
    gesture.ghost?.remove();
    markHost(frame, 'resize', false);
  },
};

const linkMode = {
  begin(gesture, frame) {
    gesture.line = svg('line', {
      class: 'timeline-link-draft',
      x1: gesture.geometry.right,
      y1: gesture.geometry.centerY,
      x2: gesture.geometry.right,
      y2: gesture.geometry.centerY,
    });
    frame.overlay.append(gesture.line);
    gesture.target = null;
    markHost(frame, 'link', true);
  },
  update(gesture, frame, pointer) {
    gesture.line.setAttribute('x2', String(pointer.x));
    gesture.line.setAttribute('y2', String(pointer.y));
    const element = linkTargetAt(gesture, frame, pointer);
    if (element !== gesture.target) {
      clearLinkTarget(gesture, frame);
      if (element) {
        const targetId = element.dataset.taskId;
        const valid = canDependOn(frame.viewModel.chart.tasks, targetId, gesture.taskId);
        element.classList.add(valid ? TARGET_CLASS : INVALID_CLASS);
        frame.host.classList.toggle(HOST_INVALID_CLASS, !valid);
        Object.assign(gesture, { target: element, targetId, valid });
      }
    }
    const targetName = gesture.targetId
      ? findTask(frame.viewModel.chart, gesture.targetId).name
      : null;
    showReadout(frame.readout, {
      text: !targetName ? 'Drop on a task' : gesture.valid ? `Link to ${targetName}` : 'Not allowed',
      x: pointer.x,
      row: rowAtOffset(frame.viewModel.rows, pointer.y) ?? gesture.row,
    });
  },
  commit(gesture, actions) {
    if (!gesture.targetId || !gesture.valid) return;
    const { taskId, targetId } = gesture;
    actions.edit('Link tasks', (chart) => addDependency(chart, targetId, taskId));
  },
  message: () => null,
  clear(gesture, frame) {
    unmarkLinkTarget(gesture, frame);
    gesture.line?.remove();
    markHost(frame, 'link', false);
  },
};

const marqueeMode = {
  begin(gesture, frame) {
    const { rows, schedule, scale } = frame.viewModel;
    gesture.bounds = { width: scale.width, height: rowsHeight(rows) };
    gesture.startPoint = clampPoint(gesture.point, gesture.bounds);
    gesture.boxes = taskBoxes({ rows, schedule, scale, sizes: frame.sizes });
    gesture.elements = barElements(frame);
    gesture.marked = [];
    gesture.ids = [];
    gesture.box = svg('rect', { class: 'timeline-marquee' });
    frame.overlay.append(gesture.box);
    markHost(frame, 'marquee', true);
  },
  update(gesture, frame, pointer) {
    const rect = marqueeRect(gesture.startPoint, clampPoint(pointer, gesture.bounds));
    gesture.box.setAttribute('x', String(rect.left));
    gesture.box.setAttribute('y', String(rect.top));
    gesture.box.setAttribute('width', String(rect.right - rect.left));
    gesture.box.setAttribute('height', String(rect.bottom - rect.top));
    gesture.ids = idsInRect(rect, gesture.boxes);
    for (const element of gesture.marked) element.classList.remove(MARKED_CLASS);
    gesture.marked = gesture.ids.map((taskId) => gesture.elements.get(taskId)).filter(Boolean);
    for (const element of gesture.marked) element.classList.add(MARKED_CLASS);
  },
  commit(gesture, actions) {
    actions.selectTasks(gesture.ids, { extend: gesture.modifiers.add });
  },
  message: () => null,
  clear(gesture, frame) {
    for (const element of gesture.marked) element.classList.remove(MARKED_CLASS);
    gesture.box?.remove();
    markHost(frame, 'marquee', false);
  },
};

const createDropLine = (frame) => {
  const line = svg('line', {
    class: DROP_LINE_CLASS,
    x1: 0,
    x2: frame.viewModel.scale.width,
    y1: 0,
    y2: 0,
    visibility: HIDDEN,
  });
  frame.overlay.append(line);
  return line;
};

const placeDropLine = (line, placement) => {
  line.setAttribute('visibility', placement ? VISIBLE : HIDDEN);
  if (!placement) return;
  line.setAttribute('y1', String(placement.top));
  line.setAttribute('y2', String(placement.top));
  line.dataset.state = placement.state;
};

const destinationText = (chart, placement) => {
  if (!placement) return 'Drop between rows';
  if (placement.state === DROP_STATES.blocked) return 'Not allowed';
  if (placement.target.newGroup) return 'New group here';
  const { parentId, phaseId } = placement.target;
  if (parentId !== null) return `Inside ${findTask(chart, parentId).name}`;
  return `In ${chart.phases.find((phase) => phase.id === phaseId).name}`;
};

const reorderMode = {
  begin(gesture, frame) {
    gesture.placement = null;
    gesture.line = createDropLine(frame);
    gesture.element.classList.add(DRAGGING_CLASS);
    markHost(frame, 'reorder', true);
  },
  update(gesture, frame, pointer) {
    const { chart, rows } = frame.viewModel;
    gesture.placement = dropPlacementAt({ chart, rows, y: pointer.y, taskId: gesture.taskId });
    gesture.element.setAttribute('transform', `translate(0 ${pointer.y - gesture.point.y})`);
    placeDropLine(gesture.line, gesture.placement);
    showReadout(frame.readout, {
      text: destinationText(chart, gesture.placement),
      x: pointer.x,
      row: rowAtOffset(rows, pointer.y) ?? gesture.row,
    });
  },
  commit(gesture, actions) {
    const { placement, taskId } = gesture;
    if (!placement) return;
    actions.placeTask(taskId, placement.target);
  },
  message: () => null,
  clear(gesture, frame) {
    gesture.element.classList.remove(DRAGGING_CLASS);
    gesture.element.removeAttribute('transform');
    gesture.line?.remove();
    markHost(frame, 'reorder', false);
  },
};

const WEEKEND_NOTE = ' · weekend skipped';

const regroupMode = {
  begin(gesture, frame) {
    gesture.placement = null;
    gesture.line = createDropLine(frame);
    markHost(frame, 'regroup', true);
  },
  update(gesture, frame, pointer) {
    const { chart, rows } = frame.viewModel;
    gesture.placement = phaseDropAt({ chart, rows, y: pointer.y, phaseId: gesture.phaseId });
    placeDropLine(gesture.line, gesture.placement);
    const name = chart.phases.find((phase) => phase.id === gesture.phaseId).name;
    showReadout(frame.readout, {
      text: gesture.placement ? `Move ${name} here` : 'Drop between groups',
      x: pointer.x,
      row: rowAtOffset(rows, pointer.y) ?? rows[0],
    });
  },
  commit(gesture, actions) {
    const { placement, phaseId } = gesture;
    if (!placement) return;
    actions.edit('Move group', (chart) => arrangePhase(chart, phaseId, placement.target));
    actions.selectPhase(phaseId);
  },
  message: () => null,
  clear(gesture, frame) {
    gesture.line?.remove();
    markHost(frame, 'regroup', false);
  },
};

const canvasPoint = (frame, clientX, clientY) => {
  const box = frame.canvas.getBoundingClientRect();
  return { x: clientX - box.left, y: clientY - box.top };
};

const samePoints = (left, right) =>
  left.length === right.length && left.every((point, index) => point.x === right[index].x && point.y === right[index].y);

const bendMode = {
  begin(gesture, frame) {
    const { predecessorId, successorId } = gesture.element.dataset;
    gesture.link = { predecessorId, successorId };
    gesture.geometry = linkGeometry({ ...frame.viewModel, sizes: frame.sizes }, predecessorId, successorId);
    gesture.paths = [...gesture.element.querySelectorAll(LINK_PATH_SELECTOR)];
    gesture.handles = [...gesture.element.querySelectorAll(LINK_HANDLE_SELECTOR)];
    gesture.original = gesture.paths.map((path) => path.getAttribute('d'));
    gesture.originalHandles = gesture.handles.map((handle) => [handle.getAttribute('cx'), handle.getAttribute('cy')]);
    gesture.startPoints =
      linkRouteOf(frame.viewModel.chart, predecessorId, successorId) ?? autoRoute(gesture.geometry);
    gesture.points = gesture.startPoints;
    const start = canvasPoint(frame, gesture.originX, gesture.originY);
    gesture.handleIndex = gesture.handles.length > 0
      ? handleAt(gesture.geometry, gesture.startPoints, start, frame.sizes.routeHandleHit)
      : null;
    gesture.segment = gesture.handleIndex === null ? segmentAt(gesture.geometry, gesture.startPoints, start) : null;
    const snapping = frame.viewModel.settings.snapLines === SNAP_ON;
    const others = [...(snapping ? frame.canvas.querySelectorAll(OTHER_LINK_PATHS_SELECTOR) : [])]
      .filter((path) => !gesture.element.contains(path))
      .map((path) => pathLines(path.getAttribute('d')));
    gesture.snapX = others.flatMap((lines) => lines.xs);
    gesture.snapY = [
      ...others.flatMap((lines) => lines.ys),
      ...(snapping ? frame.viewModel.rows.filter((row) => row.kind === 'task').map(rowCenter) : []),
    ];
    markHost(frame, 'bend', true);
  },
  update(gesture, frame, pointer) {
    const snapped = {
      x: snapTo(pointer.x, gesture.snapX, frame.sizes.routeSnap),
      y: snapTo(pointer.y, gesture.snapY, frame.sizes.routeSnap),
    };
    gesture.points =
      gesture.handleIndex === null
        ? gesture.segment
          ? dragSegment(gesture.geometry, gesture.startPoints, gesture.segment, snapped)
          : gesture.startPoints
        : dragHandle(gesture.geometry, gesture.startPoints, gesture.handleIndex, snapped);
    const d = routeDependency(gesture.geometry, gesture.points);
    for (const path of gesture.paths) path.setAttribute('d', d);
    routeHandles(gesture.geometry, gesture.points).forEach((spot, index) => {
      gesture.handles[index]?.setAttribute('cx', spot.x);
      gesture.handles[index]?.setAttribute('cy', spot.y);
    });
  },
  commit(gesture, actions) {
    const points = simplifyRoute(gesture.geometry, gesture.points);
    if (samePoints(points, gesture.startPoints)) return;
    const { predecessorId, successorId } = gesture.link;
    actions.edit('Move link', (chart) => setLinkRoute(chart, predecessorId, successorId, points));
  },
  message: () => null,
  clear(gesture, frame) {
    gesture.paths?.forEach((path, index) => path.setAttribute('d', gesture.original[index]));
    gesture.handles?.forEach((handle, index) => {
      const [cx, cy] = gesture.originalHandles[index];
      handle.setAttribute('cx', cx);
      handle.setAttribute('cy', cy);
    });
    markHost(frame, 'bend', false);
  },
};

export const GESTURE_MODES = Object.freeze({
  move: moveMode,
  resize: resizeMode,
  link: linkMode,
  marquee: marqueeMode,
  reorder: reorderMode,
  regroup: regroupMode,
  bend: bendMode,
});

export const endPreview = (gesture, frame) => {
  GESTURE_MODES[gesture.mode].clear(gesture, frame);
  hideReadout(frame.readout);
};
