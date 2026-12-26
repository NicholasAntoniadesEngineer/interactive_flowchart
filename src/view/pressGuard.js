const BUTTON_SELECTOR = 'button';
const KEYBOARD_DETAIL = 0;
const CAPTURE = Object.freeze({ capture: true });
const GUARDED_EVENTS = Object.freeze(['mousedown', 'mouseup', 'click']);

const buttonAt = (target) => (typeof target?.closest === 'function' ? target.closest(BUTTON_SELECTOR) : null);

export const isStrayClick = ({ button, pressed, detail }) =>
  button !== null && detail !== KEYBOARD_DETAIL && button !== pressed;

export const installPressGuard = (host) => {
  let pressed = null;
  host.ownerDocument.addEventListener(
    'pointerdown',
    (pointerEvent) => {
      pressed = buttonAt(pointerEvent.target);
    },
    CAPTURE,
  );
  const guard = (mouseEvent) => {
    if (!isStrayClick({ button: buttonAt(mouseEvent.target), pressed, detail: mouseEvent.detail })) return;
    mouseEvent.preventDefault();
    mouseEvent.stopPropagation();
  };
  for (const type of GUARDED_EVENTS) host.addEventListener(type, guard, CAPTURE);
};
