import { TABLE_WIDTH_MAX, TABLE_WIDTH_MIN, applyColumnSizes } from '../app/columnSizes.js';
import { html } from './dom.js';

const PRIMARY_BUTTON = 0;
const KEY_STEP = 16;
const LARGE_KEY_STEP = 64;
const RESIZING_CLASS = 'is-resizing-table';
const KEY_DIRECTIONS = Object.freeze({ ArrowLeft: -1, ArrowRight: 1 });
const TIP = 'Drag to resize the task table. Double-click to reset';

const clampWidth = (width) => Math.round(Math.min(TABLE_WIDTH_MAX, Math.max(TABLE_WIDTH_MIN, width)));

export const createTableSplitter = ({ board, measure, actions }) => {
  const root = document.documentElement;
  let drag = null;
  let columnSizes = null;

  const preview = (width) => root.style.setProperty('--table-width-custom', `${width}px`);

  const restore = () => {
    if (columnSizes) applyColumnSizes(root, columnSizes);
  };

  const finish = (commit) => {
    if (!drag) return;
    const { pointerId, moved } = drag;
    drag = null;
    root.classList.remove(RESIZING_CLASS);
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    if (commit && moved) actions.setTableWidth(clampWidth(measure()));
    else restore();
  };

  const handle = html('div', {
    class: 'board-splitter-handle',
    role: 'separator',
    tabIndex: 0,
    'aria-orientation': 'vertical',
    'aria-label': 'Table width',
    'aria-valuemin': TABLE_WIDTH_MIN,
    'aria-valuemax': TABLE_WIDTH_MAX,
    'data-tip': TIP,
    onPointerdown: (event) => {
      if (event.button !== PRIMARY_BUTTON) return;
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      drag = { pointerId: event.pointerId, x: event.clientX, width: measure(), moved: false };
      root.classList.add(RESIZING_CLASS);
    },
    onPointermove: (event) => {
      if (drag?.pointerId !== event.pointerId || event.clientX === drag.x) return;
      drag.moved = true;
      preview(clampWidth(drag.width + event.clientX - drag.x));
    },
    onPointerup: (event) => {
      if (drag?.pointerId === event.pointerId) finish(true);
    },
    onPointercancel: () => finish(false),
    onLostpointercapture: () => finish(true),
    onDblclick: () => actions.setTableWidth(null),
    onKeydown: (event) => {
      const direction = KEY_DIRECTIONS[event.key];
      if (!direction) return;
      event.preventDefault();
      event.stopPropagation();
      const step = event.shiftKey ? LARGE_KEY_STEP : KEY_STEP;
      actions.setTableWidth(clampWidth(measure() + direction * step));
    },
  });

  board.append(html('div', { class: 'board-splitter' }, handle));

  return {
    render(viewModel) {
      columnSizes = viewModel.columnSizes;
      if (!drag) handle.setAttribute('aria-valuenow', String(clampWidth(measure())));
    },
  };
};
