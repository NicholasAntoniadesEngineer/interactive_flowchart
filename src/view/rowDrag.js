import { html } from './dom.js';
import { dropPlacementAt, phaseDropAt } from './rowDrop.js';

const PRIMARY_BUTTON = 0;
const MOUSE_POINTER = 'mouse';
const DRAG_THRESHOLD = 4;
const EDGE_ZONE = 32;
const EDGE_STEP = 12;
const LINE_CENTRE = 1;
const BULLET_DEPTH_OFFSET = 2;
const NO_FRAME = 0;
const ROOT_CLASS = 'is-reordering-rows';
const DRAGGED_ATTRIBUTE = 'data-reordering';
const DEPTH_PROPERTY = '--row-depth';
const NAME_CELL_SELECTOR = '.cell-name';
const ESCAPE_KEY = 'Escape';
const CAPTURE = Object.freeze({ capture: true });
const PASSIVE = Object.freeze({ passive: true });

const pixels = (value) => `${value}px`;

const PHASE_KIND = 'phase';

const indentMetrics = (element, kind) => {
  const row = getComputedStyle(element);
  const edges = { start: parseFloat(row.paddingInlineStart), end: parseFloat(row.paddingInlineEnd) };
  if (kind === PHASE_KIND) return { ...edges, step: null };
  const depth = Number(element.style.getPropertyValue(DEPTH_PROPERTY));
  const cell = element.querySelector(NAME_CELL_SELECTOR);
  if (!cell || !(depth > 0)) throw new Error('A task row needs a name cell and a depth');
  return { ...edges, step: parseFloat(getComputedStyle(cell).paddingInlineStart) / depth };
};

const lineStart = (kind, metrics, placement) =>
  kind === PHASE_KIND ? metrics.start : metrics.start + (placement.depth + BULLET_DEPTH_OFFSET) * metrics.step;

const placementFor = (drag, viewModel, y) =>
  drag.kind === PHASE_KIND
    ? phaseDropAt({ chart: viewModel.chart, rows: viewModel.rows, y, phaseId: drag.id })
    : dropPlacementAt({ chart: viewModel.chart, rows: viewModel.rows, y, taskId: drag.id });

export const installRowDrag = ({ host, board, canStart, itemAt, rowElementOf, getViewModel, onDrop }) => {
  const root = document.documentElement;
  const line = html('div', { class: 'row-drop-line', hidden: true, 'aria-hidden': 'true' });
  board.append(line);
  let press = null;
  let drag = null;

  const hideLine = () => {
    line.hidden = true;
  };

  const showLine = () => {
    const { placement, metrics, headerHeight, kind } = drag;
    if (!placement) return hideLine();
    const hostBox = host.getBoundingClientRect();
    const boardBox = board.getBoundingClientRect();
    const top = hostBox.top + placement.top;
    if (top < boardBox.top + headerHeight || top > boardBox.bottom) return hideLine();
    const start = lineStart(kind, metrics, placement);
    line.hidden = false;
    line.dataset.state = placement.state;
    line.style.top = pixels(top - LINE_CENTRE);
    line.style.left = pixels(hostBox.left + start);
    line.style.width = pixels(Math.max(0, hostBox.width - start - metrics.end));
    return undefined;
  };

  const update = () => {
    drag.placement = placementFor(drag, getViewModel(), drag.clientY - host.getBoundingClientRect().top);
    showLine();
  };

  const edgeVelocity = () => {
    const box = board.getBoundingClientRect();
    if (drag.clientY < box.top + drag.headerHeight + EDGE_ZONE) return -EDGE_STEP;
    if (drag.clientY > box.bottom - EDGE_ZONE) return EDGE_STEP;
    return 0;
  };

  const tick = () => {
    if (!drag) return;
    drag.frame = NO_FRAME;
    const velocity = edgeVelocity();
    if (velocity === 0) return;
    const before = board.scrollTop;
    board.scrollTop += velocity;
    if (board.scrollTop === before) return;
    update();
    drag.frame = requestAnimationFrame(tick);
  };

  const onKeydown = (event) => {
    if (event.key !== ESCAPE_KEY) return;
    event.preventDefault();
    event.stopPropagation();
    finish(false);
  };

  const finish = (commit) => {
    if (!drag) return;
    const { pointerId, kind, id, placement, frame, element } = drag;
    drag = null;
    if (frame !== NO_FRAME) cancelAnimationFrame(frame);
    hideLine();
    root.classList.remove(ROOT_CLASS);
    element.removeAttribute(DRAGGED_ATTRIBUTE);
    window.removeEventListener('keydown', onKeydown, CAPTURE);
    if (host.hasPointerCapture(pointerId)) host.releasePointerCapture(pointerId);
    if (commit && placement) onDrop({ kind, id, target: placement.target });
  };

  const begin = (event) => {
    const { pointerId, kind, id } = press;
    press = null;
    const element = rowElementOf(kind, id);
    if (!element) return;
    drag = {
      pointerId,
      kind,
      id,
      element,
      clientY: event.clientY,
      placement: null,
      frame: NO_FRAME,
      metrics: indentMetrics(element, kind),
      headerHeight: getViewModel().metrics.headerHeight,
    };
    host.setPointerCapture(pointerId);
    root.classList.add(ROOT_CLASS);
    element.setAttribute(DRAGGED_ATTRIBUTE, '');
    window.addEventListener('keydown', onKeydown, CAPTURE);
    update();
  };

  host.addEventListener('pointerdown', (event) => {
    press = null;
    if (event.pointerType !== MOUSE_POINTER || event.button !== PRIMARY_BUTTON || !canStart(event)) return;
    const item = itemAt(event.target);
    if (item) press = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, ...item };
  });

  host.addEventListener('pointermove', (event) => {
    if (drag?.pointerId === event.pointerId) {
      drag.clientY = event.clientY;
      update();
      if (drag.frame === NO_FRAME && edgeVelocity() !== 0) drag.frame = requestAnimationFrame(tick);
      return;
    }
    if (press?.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_THRESHOLD) return;
    begin(event);
  });

  host.addEventListener('pointerup', (event) => {
    press = null;
    if (drag?.pointerId !== event.pointerId) return;
    event.stopImmediatePropagation();
    finish(true);
  });

  host.addEventListener('pointercancel', () => {
    press = null;
    finish(false);
  });

  host.addEventListener('lostpointercapture', () => finish(false));

  board.addEventListener(
    'scroll',
    () => {
      if (drag) update();
    },
    PASSIVE,
  );

  return Object.freeze({ isDragging: () => drag !== null });
};
