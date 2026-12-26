const GUARDED_EVENTS = ['mousedown', 'mouseup', 'click'];
const KEYBOARD_DETAIL = 0;

export const installGhostClickGuard = (host) => {
  let pressedInside = false;
  const onPointerDown = (event) => {
    pressedInside = event.target instanceof Node && host.contains(event.target);
  };
  const onMouse = (event) => {
    if (pressedInside || event.detail === KEYBOARD_DETAIL) return;
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener('pointerdown', onPointerDown, true);
  for (const type of GUARDED_EVENTS) host.addEventListener(type, onMouse, true);
};
