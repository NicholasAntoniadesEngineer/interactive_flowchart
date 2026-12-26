const NAVIGATION_KEYS = new Set([
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);
const HOVER_POINTERS = new Set(['mouse', 'pen']);
const TOUCH_SLOP = 4;

export const isNavigationKey = (key) => NAVIGATION_KEYS.has(key);

export const isHoverPointer = (pointerType) => HOVER_POINTERS.has(pointerType);

const near = (point, x, y) => Math.abs(point.x - x) <= TOUCH_SLOP && Math.abs(point.y - y) <= TOUCH_SLOP;

export const createTipIntent = () => {
  let navigating = false;
  let touchPoint = null;
  return {
    noteKey(key) {
      navigating = isNavigationKey(key);
    },
    notePress({ pointerType, x, y }) {
      navigating = false;
      touchPoint = isHoverPointer(pointerType) ? null : { x, y };
    },
    noteMove({ pointerType, x, y }) {
      if (!touchPoint || !isHoverPointer(pointerType) || near(touchPoint, x, y)) return false;
      touchPoint = null;
      return true;
    },
    allowsHover({ pointerType }) {
      return isHoverPointer(pointerType) && touchPoint === null;
    },
    get fromKeyboard() {
      return navigating;
    },
  };
};
