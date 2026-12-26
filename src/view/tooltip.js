import { createTipIntent, isHoverPointer } from './tipIntent.js';

const TIP_ATTRIBUTE = 'data-tip';
const TIP_ID = 'tooltip';
const SHOW_DELAY_MS = 500;
const WARM_DELAY_MS = 60;
const WARM_WINDOW_MS = 600;
const ANCHOR_GAP = 8;
const POINTER_CLEARANCE = 18;
const VIEWPORT_MARGIN = 8;
const ARROW_INSET = 12;
const HALF = 2;

const tipTargetOf = (node) => (node instanceof Element ? node.closest(`[${TIP_ATTRIBUTE}]`) : null);

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

const fitsBelow = (top, height) => top + height <= window.innerHeight - VIEWPORT_MARGIN;

const fitsAbove = (top) => top >= VIEWPORT_MARGIN;

const verticalPlacement = (anchorBox, tipBox, pointer) => {
  const below = anchorBox.bottom + ANCHOR_GAP;
  if (fitsBelow(below, tipBox.height)) return { side: 'below', top: below };
  const above = anchorBox.top - ANCHOR_GAP - tipBox.height;
  if (fitsAbove(above)) return { side: 'above', top: above };
  const pointerY = pointer?.y ?? anchorBox.top;
  const underPointer = pointerY + POINTER_CLEARANCE;
  if (fitsBelow(underPointer, tipBox.height)) return { side: 'below', top: underPointer };
  return { side: 'above', top: Math.max(VIEWPORT_MARGIN, pointerY - POINTER_CLEARANCE - tipBox.height) };
};

const place = (tip, anchorBox, pointer) => {
  const tipBox = tip.getBoundingClientRect();
  const insideAnchor =
    pointer && pointer.x >= anchorBox.left && pointer.x <= anchorBox.right ? pointer.x : null;
  const focusX = insideAnchor ?? anchorBox.left + anchorBox.width / HALF;
  const maxLeft = window.innerWidth - tipBox.width - VIEWPORT_MARGIN;
  const left = clamp(focusX - tipBox.width / HALF, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, maxLeft));
  const { side, top } = verticalPlacement(anchorBox, tipBox, pointer);
  const arrow = clamp(focusX - left, ARROW_INSET, Math.max(ARROW_INSET, tipBox.width - ARROW_INSET));
  tip.dataset.side = side;
  tip.style.setProperty('--tooltip-x', `${Math.round(left)}px`);
  tip.style.setProperty('--tooltip-y', `${Math.round(top)}px`);
  tip.style.setProperty('--tooltip-arrow-x', `${Math.round(arrow)}px`);
};

export const installTooltips = ({ root = document }) => {
  const tip = document.createElement('div');
  tip.className = 'tooltip';
  tip.id = TIP_ID;
  tip.setAttribute('role', 'tooltip');
  tip.setAttribute('popover', 'manual');
  document.body.append(tip);

  let timer = null;
  let current = null;
  let pointer = null;
  let hiddenAt = Number.NEGATIVE_INFINITY;
  const intent = createTipIntent();

  const isOpen = () => tip.matches(':popover-open');

  const hide = () => {
    clearTimeout(timer);
    timer = null;
    if (current) current.removeAttribute('aria-describedby');
    if (isOpen()) {
      tip.hidePopover();
      hiddenAt = performance.now();
    }
    current = null;
  };

  const show = (target) => {
    const text = target.getAttribute(TIP_ATTRIBUTE);
    if (!text || !target.isConnected) return;
    current = target;
    tip.textContent = text;
    target.setAttribute('aria-describedby', TIP_ID);
    if (isOpen()) tip.hidePopover();
    tip.style.setProperty('--tooltip-x', '0px');
    tip.style.setProperty('--tooltip-y', '0px');
    tip.showPopover();
    place(tip, target.getBoundingClientRect(), pointer);
  };

  const schedule = (target) => {
    if (target === current) return;
    const warm = isOpen() || performance.now() - hiddenAt < WARM_WINDOW_MS;
    hide();
    if (!target?.getAttribute(TIP_ATTRIBUTE)) return;
    timer = setTimeout(() => show(target), warm ? WARM_DELAY_MS : SHOW_DELAY_MS);
  };

  const pointOf = (event) => ({ pointerType: event.pointerType, x: event.clientX, y: event.clientY });
  const onOver = (event) => {
    if (!intent.allowsHover(pointOf(event))) return;
    pointer = { x: event.clientX, y: event.clientY };
    schedule(tipTargetOf(event.target));
  };
  const onMove = (event) => {
    const restored = intent.noteMove(pointOf(event));
    if (isHoverPointer(event.pointerType)) pointer = { x: event.clientX, y: event.clientY };
    if (restored) schedule(tipTargetOf(event.target));
  };
  const onOut = (event) => {
    if (event.relatedTarget === null) hide();
  };
  const onFocus = (event) => {
    if (!intent.fromKeyboard) return;
    if (event.target instanceof Element && event.target.matches(':focus-visible')) {
      pointer = null;
      schedule(tipTargetOf(event.target));
    }
  };
  const onKey = (event) => {
    intent.noteKey(event.key);
    if (event.key === 'Escape') hide();
  };
  const onPress = (event) => {
    intent.notePress(pointOf(event));
    hide();
  };
  const watcher = new MutationObserver(() => {
    if (!current) return;
    if (!current.isConnected) hide();
    else if (isOpen() && tip.textContent !== current.getAttribute(TIP_ATTRIBUTE)) {
      tip.textContent = current.getAttribute(TIP_ATTRIBUTE) ?? '';
    }
  });
  watcher.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [TIP_ATTRIBUTE],
  });

  const listeners = [
    [root, 'pointerover', onOver, false],
    [root, 'pointermove', onMove, true],
    [root, 'pointerout', onOut, false],
    [root, 'focusin', onFocus, false],
    [root, 'pointerdown', onPress, true],
    [root, 'focusout', hide, false],
    [root, 'keydown', onKey, true],
    [window, 'scroll', hide, true],
    [window, 'blur', hide, false],
    [window, 'resize', hide, false],
  ];
  for (const [target, type, listener, capture] of listeners) {
    target.addEventListener(type, listener, capture);
  }

  return () => {
    hide();
    watcher.disconnect();
    for (const [target, type, listener, capture] of listeners) {
      target.removeEventListener(type, listener, capture);
    }
    tip.remove();
  };
};
