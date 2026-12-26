import { selectionRow } from '../../app/selection.js';
import { isPhoneShell } from '../../app/shellClass.js';
import { boardFlag, isDisplayed } from './boardFlags.js';

const REVEAL_FLAG = '--board-reveal';
const REVEAL_ACTIVE = 'selection';
const REVEAL_LEAD_PIXELS = 24;
const TOUCH_TARGET_PROPERTY = '--control-touch-size';
const SMOOTH = 'smooth';
const INSTANT = 'instant';
const ARRIVAL_PIXELS = 1;
const CAPTURE = Object.freeze({ capture: true });
const PASSIVE = Object.freeze({ passive: true });

const pixels = (value) => {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) throw new Error(`Board length "${value}" is not a length`);
  return parsed;
};

const rowOf = (viewModel) => {
  const wanted = selectionRow(viewModel.selection);
  if (!wanted) return null;
  return viewModel.rows.find((row) => row.kind === wanted.kind && row.id === wanted.id) ?? null;
};

const spanOf = (viewModel, row) =>
  (row.kind === 'task' ? viewModel.schedule.tasks : viewModel.schedule.phases).get(row.id) ?? null;

const rowKeyOf = (viewModel) => {
  const row = selectionRow(viewModel.selection);
  return row ? `${row.kind}:${row.id}` : null;
};

const LEADING_SHARE = 0.5;

export const barInView = ({ start, end, visibleLeft, visibleRight, minVisible }) =>
  Math.min(end, visibleRight) - Math.max(start, visibleLeft) >= Math.min(end - start, minVisible);

const leads = ({ start, end, visibleLeft, visibleRight }) =>
  start >= visibleLeft && start <= visibleLeft + (visibleRight - visibleLeft) * LEADING_SHARE && end <= visibleRight;

export const scrollWithin = (value, size, viewport) => Math.min(Math.max(0, value), Math.max(0, size - viewport));

export const rowScrollTop = ({ top, bottom, visibleTop, visibleBottom, scrollTop }) => {
  if (visibleBottom <= visibleTop) return scrollTop;
  if (top < visibleTop || bottom - top > visibleBottom - visibleTop) return scrollTop + top - visibleTop;
  if (bottom > visibleBottom) return scrollTop + bottom - visibleBottom;
  return scrollTop;
};

export const createSelectionReveal = ({ board, table, canvas, sheet }) => {
  let latest = null;
  let shownKey = null;
  let frame = 0;
  let pending = null;
  let pressed = false;
  let heading = null;

  const verticalTarget = (row, style, from) => {
    const top = latest.metrics.headerHeight + row.top;
    return rowScrollTop({
      top,
      bottom: top + row.height,
      visibleTop: from + pixels(style.scrollPaddingTop),
      visibleBottom: from + board.clientHeight - pixels(style.scrollPaddingBottom),
      scrollTop: from,
    });
  };

  const horizontalTarget = (row, leading, style, from) => {
    const span = spanOf(latest, row);
    if (!span || !isDisplayed(canvas)) return from;
    const boardLeft = board.getBoundingClientRect().left;
    const canvasLeft = canvas.getBoundingClientRect().left - boardLeft + board.scrollLeft;
    const stickyWidth = isDisplayed(table) ? table.getBoundingClientRect().width : 0;
    const start = canvasLeft + latest.scale.x(span.start);
    const end = canvasLeft + latest.scale.x(span.end);
    const visibleLeft = from + stickyWidth;
    const visibleRight = from + board.clientWidth;
    const extent = { start, end, visibleLeft, visibleRight };
    const minVisible = pixels(style.getPropertyValue(TOUCH_TARGET_PROPERTY));
    if (leading ? leads(extent) : barInView({ ...extent, minVisible })) return from;
    return Math.max(0, start - stickyWidth - REVEAL_LEAD_PIXELS);
  };

  const reveal = () => {
    frame = 0;
    const request = pending;
    pending = null;
    if (!latest || boardFlag(board, REVEAL_FLAG) !== REVEAL_ACTIVE) return;
    const row = rowOf(latest);
    if (!row) return;
    const style = getComputedStyle(board);
    const from = heading ?? { top: board.scrollTop, left: board.scrollLeft };
    const top = scrollWithin(verticalTarget(row, style, from.top), board.scrollHeight, board.clientHeight);
    const left = scrollWithin(
      horizontalTarget(row, request.leading, style, from.left),
      board.scrollWidth,
      board.clientWidth,
    );
    if (top === board.scrollTop && left === board.scrollLeft) {
      heading = null;
      return;
    }
    const behavior = heading === null ? request.behavior : SMOOTH;
    heading = behavior === SMOOTH ? { top, left } : null;
    board.scrollTo({ top, left, behavior });
  };

  const arrived = () =>
    Math.abs(board.scrollTop - heading.top) < ARRIVAL_PIXELS &&
    Math.abs(board.scrollLeft - heading.left) < ARRIVAL_PIXELS;

  board.addEventListener(
    'scroll',
    () => {
      if (heading !== null && arrived()) heading = null;
    },
    PASSIVE,
  );
  board.addEventListener(
    'wheel',
    () => {
      heading = null;
    },
    PASSIVE,
  );

  const schedule = ({ behavior, leading }) => {
    pending = {
      behavior: pending?.behavior === SMOOTH ? SMOOTH : behavior,
      leading: Boolean(pending?.leading) || leading,
    };
    if (pressed || frame !== 0) return;
    frame = requestAnimationFrame(reveal);
  };

  board.addEventListener('pointerdown', () => {
    pressed = true;
    heading = null;
  });
  const release = () => {
    if (!pressed) return;
    pressed = false;
    if (pending !== null && frame === 0) frame = requestAnimationFrame(reveal);
  };
  window.addEventListener('pointerup', release, CAPTURE);
  window.addEventListener('pointercancel', release, CAPTURE);

  new ResizeObserver(() => {
    if (shownKey !== null) schedule({ behavior: INSTANT, leading: false });
  }).observe(sheet);

  new ResizeObserver(() => {
    if (shownKey !== null && isPhoneShell(latest.shellClass)) schedule({ behavior: INSTANT, leading: false });
  }).observe(board);

  return {
    render(viewModel) {
      latest = viewModel;
      const key = rowKeyOf(viewModel);
      if (key === shownKey) return;
      shownKey = key;
      if (key !== null) schedule({ behavior: SMOOTH, leading: false });
    },
    revealLeading() {
      if (shownKey !== null) schedule({ behavior: INSTANT, leading: true });
    },
  };
};
