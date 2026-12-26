import { TAP_SLOP_PX } from './inspector/sheetDetents.js';

export const LONG_PRESS_MS = 450;

const PRIMARY_BUTTON = 0;
const KEYBOARD_DETAIL = 0;
const HOLD_POINTERS = new Set(['touch', 'pen']);
const HOST_CLASS = 'long-press';
const PENDING_CLASS = 'long-press-pending';
const DURATION_PROPERTY = '--long-press-duration';

const IDLE = 'idle';
const PENDING = 'pending';
const HELD = 'held';
const SPENT = 'spent';

export const isHoldPointer = ({ pointerType, isPrimary, button }) =>
  HOLD_POINTERS.has(pointerType) && isPrimary && button === PRIMARY_BUTTON;

export const beyondSlop = (origin, point) =>
  Math.hypot(point.x - origin.x, point.y - origin.y) > TAP_SLOP_PX;

export const createHoldTracker = ({ startTimer, stopTimer, onHold }) => {
  let state = { phase: IDLE };

  const settle = (next) => {
    if (state.phase === PENDING) stopTimer(state.timer);
    state = next;
  };

  const fire = (press) => {
    if (state !== press) return;
    state = { ...press, phase: HELD, timer: null };
    onHold({ element: press.element, x: press.x, y: press.y });
  };

  const owns = (pointerId) => state.pointerId === pointerId;

  return {
    press({ pointerId, x, y, element }) {
      settle({ phase: IDLE });
      const press = { phase: PENDING, pointerId, element, x, y, originX: x, originY: y, timer: null };
      state = press;
      press.timer = startTimer(() => fire(press));
    },
    move({ pointerId, x, y }) {
      if (state.phase !== PENDING || !owns(pointerId)) return;
      if (beyondSlop({ x: state.originX, y: state.originY }, { x, y })) settle({ phase: IDLE });
      else Object.assign(state, { x, y });
    },
    release(pointerId) {
      if (!owns(pointerId)) return false;
      const held = state.phase === HELD;
      settle(held ? { phase: SPENT } : { phase: IDLE });
      return held;
    },
    abort(pointerId) {
      if (!owns(pointerId)) return;
      settle(state.phase === HELD ? { phase: SPENT } : { phase: IDLE });
    },
    interrupt() {
      if (state.phase !== HELD) settle({ phase: IDLE });
    },
    get pendingElement() {
      return state.phase === PENDING ? state.element : null;
    },
    get holding() {
      return state.phase === HELD;
    },
    get swallowing() {
      return state.phase === HELD || state.phase === SPENT;
    },
  };
};

const stop = (domEvent) => {
  domEvent.preventDefault();
  domEvent.stopImmediatePropagation();
};

export const installLongPress = ({ host, selector, enabled, onHold }) => {
  const doc = host.ownerDocument;
  let marked = null;

  const holdable = (node) => {
    const element = node instanceof Element ? node.closest(selector) : null;
    return element && host.contains(element) ? element : null;
  };

  const holdTarget = (domEvent) => {
    if (!isHoldPointer(domEvent)) return null;
    const element = holdable(domEvent.target);
    return element && enabled() ? element : null;
  };

  const tracker = createHoldTracker({
    startTimer: (run) => setTimeout(run, LONG_PRESS_MS),
    stopTimer: (timer) => clearTimeout(timer),
    onHold: (hold) => {
      sync();
      const element = hold.element.isConnected ? hold.element : holdable(doc.elementFromPoint(hold.x, hold.y));
      if (element) onHold({ ...hold, element });
    },
  });

  const sync = () => {
    const element = tracker.pendingElement;
    if (element === marked) return;
    marked?.classList.remove(PENDING_CLASS);
    element?.classList.add(PENDING_CLASS);
    marked = element;
  };

  const onDown = (domEvent) => {
    const element = holdTarget(domEvent);
    if (element) {
      tracker.press({ pointerId: domEvent.pointerId, x: domEvent.clientX, y: domEvent.clientY, element });
    } else {
      tracker.interrupt();
    }
    sync();
  };
  const onMove = (domEvent) => {
    tracker.move({ pointerId: domEvent.pointerId, x: domEvent.clientX, y: domEvent.clientY });
    sync();
  };
  const onUp = (domEvent) => {
    if (tracker.release(domEvent.pointerId)) stop(domEvent);
    sync();
  };
  const onCancel = (domEvent) => {
    tracker.abort(domEvent.pointerId);
    sync();
  };
  const onClick = (domEvent) => {
    if (tracker.swallowing && domEvent.detail !== KEYBOARD_DETAIL) stop(domEvent);
  };
  const onQuiet = () => {
    tracker.interrupt();
    sync();
  };
  const onTouchMove = (touchEvent) => {
    if (tracker.holding) touchEvent.preventDefault();
  };
  const onMenu = (menuEvent) => {
    if (tracker.holding || tracker.pendingElement) menuEvent.preventDefault();
  };

  const listeners = [
    [doc, 'pointerdown', onDown, { capture: true }],
    [doc, 'pointermove', onMove, { capture: true }],
    [doc, 'pointerup', onUp, { capture: true }],
    [doc, 'pointercancel', onCancel, { capture: true }],
    [doc, 'click', onClick, { capture: true }],
    [doc, 'keydown', onQuiet, { capture: true }],
    [doc.defaultView, 'blur', onQuiet, {}],
    [host, 'touchmove', onTouchMove, { passive: false }],
    [host, 'contextmenu', onMenu, {}],
  ];
  for (const [target, type, listener, options] of listeners) target.addEventListener(type, listener, options);
  host.classList.add(HOST_CLASS);
  host.style.setProperty(DURATION_PROPERTY, `${LONG_PRESS_MS}ms`);

  return () => {
    tracker.interrupt();
    sync();
    for (const [target, type, listener, options] of listeners) {
      target.removeEventListener(type, listener, options);
    }
    host.classList.remove(HOST_CLASS);
    host.style.removeProperty(DURATION_PROPERTY);
  };
};
