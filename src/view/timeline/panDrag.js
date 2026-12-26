const MIDDLE_BUTTON = 1;
const SECONDARY_BUTTON = 2;
const PAN_BUTTONS = Object.freeze([MIDDLE_BUTTON, SECONDARY_BUTTON]);
const OBJECT_SELECTOR = '[data-task-id], .timeline-link, .timeline-groups, button, a, input';
const PANNING_CLASS = 'is-panning';

export const isPanStart = (pointerEvent) =>
  PAN_BUTTONS.includes(pointerEvent.button) && !pointerEvent.target.closest(OBJECT_SELECTOR);

export const installPan = ({ hosts, scroller, root }) => {
  let pan = null;

  const move = (pointerEvent) => {
    if (pan === null || pointerEvent.pointerId !== pan.pointerId) return;
    const board = scroller();
    board.scrollLeft -= pointerEvent.clientX - pan.x;
    board.scrollTop -= pointerEvent.clientY - pan.y;
    pan.x = pointerEvent.clientX;
    pan.y = pointerEvent.clientY;
  };

  const end = (pointerEvent) => {
    if (pan === null || pointerEvent.pointerId !== pan.pointerId) return;
    pan.host.releasePointerCapture(pan.pointerId);
    pan = null;
    root.classList.remove(PANNING_CLASS);
  };

  const begin = (pointerEvent) => {
    if (pan !== null || !isPanStart(pointerEvent)) return;
    pointerEvent.preventDefault();
    const host = pointerEvent.currentTarget;
    host.setPointerCapture(pointerEvent.pointerId);
    pan = { host, pointerId: pointerEvent.pointerId, x: pointerEvent.clientX, y: pointerEvent.clientY };
    root.classList.add(PANNING_CLASS);
  };

  const quietMenu = (menuEvent) => {
    if (!menuEvent.target.closest(OBJECT_SELECTOR)) menuEvent.preventDefault();
  };

  for (const host of hosts) {
    host.addEventListener('pointerdown', begin);
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerup', end);
    host.addEventListener('pointercancel', end);
    host.addEventListener('contextmenu', quietMenu);
  }
};
