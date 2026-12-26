import { html } from './dom.js';
import { hasIcon, icon } from './icons.js';

const MAX_GROUPS = 3;
const POINT_SIZE = 1;
const DANGER_TONE = 'danger';
const KEYBOARD_DETAIL = 0;
const SIDE_BELOW = 'below';
const SIDE_ABOVE = 'above';
const SIDE_BESIDE = 'beside';
const SIDE_OVER = 'over';
const MENU_CLASS = 'context-menu';
const POINT_CLASS = 'context-menu-point';
const SOURCE_CLASS = 'context-menu-source';
const ITEM_SELECTOR = '[data-menu-item]';
const CHECK_ICON = 'check';
const PRESSED_CLASS = 'context-menu-item-pressed';
const FOLLOW_UP_EVENTS = ['mousedown', 'mouseup', 'click'];
const FOCUS_STEPS = Object.freeze({ ArrowDown: 1, ArrowUp: -1 });
const FOCUS_ENDS = Object.freeze({ Home: 0, End: -1 });
const CAPTURE = Object.freeze({ capture: true });
const BUBBLE = Object.freeze({ capture: false });

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

const requireText = (value, what) => {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`A menu item needs ${what}`);
};

export const checkMenuGroups = (groups) => {
  if (!Array.isArray(groups) || groups.length === 0 || groups.length > MAX_GROUPS) {
    throw new RangeError(`A menu needs one to ${MAX_GROUPS} groups`);
  }
  if (groups.some((group) => !Array.isArray(group) || group.length === 0)) {
    throw new RangeError('A menu group needs at least one item');
  }
  const items = groups.flat();
  for (const item of items) {
    requireText(item.id, 'an id');
    requireText(item.label, 'a label');
    requireText(item.tip, 'a tip');
    if (typeof item.run !== 'function') throw new TypeError(`Menu item "${item.id}" needs a run function`);
    if (item.icon !== undefined && !hasIcon(item.icon)) throw new RangeError(`Unknown icon "${item.icon}"`);
    if (item.checked !== undefined && typeof item.checked !== 'boolean') {
      throw new TypeError(`Menu item "${item.id}" checked must be true or false`);
    }
  }
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    throw new RangeError('Menu item ids must be unique');
  }
  const firstDanger = items.findIndex((item) => item.tone === DANGER_TONE);
  if (firstDanger >= 0 && items.slice(firstDanger).some((item) => item.tone !== DANGER_TONE)) {
    throw new RangeError('Destructive menu items go last');
  }
  return groups;
};

export const anchorBox = ({ rect, point, viewport }) => {
  const top = clamp(point ? Math.min(rect.top, point.y) : rect.top, 0, viewport.height);
  const bottom = clamp(point ? Math.max(rect.bottom, point.y + POINT_SIZE) : rect.bottom, top, viewport.height);
  if (point) {
    const left = clamp(point.x, 0, viewport.width - POINT_SIZE);
    return { left, top, width: POINT_SIZE, height: bottom - top };
  }
  const left = clamp(rect.left, 0, viewport.width);
  const right = clamp(rect.right, left, viewport.width);
  return { left, top, width: right - left, height: bottom - top };
};

export const menuSide = ({ below, above, beside, whole, menuBlock, menuInline }) => {
  if (menuBlock <= below) return SIDE_BELOW;
  if (menuBlock <= above) return SIDE_ABOVE;
  if (menuInline <= beside) return SIDE_BESIDE;
  if (menuBlock <= whole) return SIDE_OVER;
  return below >= above ? SIDE_BELOW : SIDE_ABOVE;
};

const stop = (domEvent) => {
  domEvent.preventDefault();
  domEvent.stopImmediatePropagation();
};

let parts = null;
let current = null;

const ensureParts = () => {
  if (parts) return parts;
  const menu = html('div', {
    class: MENU_CLASS,
    popover: 'manual',
    role: 'menu',
    'aria-label': 'Actions',
    tabIndex: -1,
  });
  const point = html('div', { class: POINT_CLASS, 'aria-hidden': 'true' });
  document.body.append(point, menu);
  parts = { menu, point };
  return parts;
};

const isCheckable = (item) => item.checked !== undefined;

const checkSlot = (item) =>
  item.checked
    ? icon(CHECK_ICON)
    : html('span', { class: 'context-menu-check', 'aria-hidden': 'true' });

const itemButton = (item, checkable) =>
  html(
    'button',
    {
      type: 'button',
      class: item.tone === DANGER_TONE ? 'context-menu-item context-menu-item-danger' : 'context-menu-item',
      role: isCheckable(item) ? 'menuitemradio' : 'menuitem',
      'aria-checked': isCheckable(item) ? String(item.checked) : null,
      'data-tip': item.tip,
      dataset: { menuItem: item.id },
      tabIndex: -1,
    },
    checkable ? checkSlot(item) : null,
    html('span', { class: 'context-menu-label' }, item.label),
    item.icon ? icon(item.icon) : null,
  );

const marginsFor = (menu, side) => {
  menu.dataset.side = side;
  const style = getComputedStyle(menu);
  return {
    block: Number.parseFloat(style.marginBlockStart) + Number.parseFloat(style.marginBlockEnd),
    inline: Number.parseFloat(style.marginInlineStart) + Number.parseFloat(style.marginInlineEnd),
  };
};

const anchorAt = (point, box) => {
  point.style.setProperty('--context-menu-left', `${box.left}px`);
  point.style.setProperty('--context-menu-top', `${box.top}px`);
  point.style.setProperty('--context-menu-width', `${box.width}px`);
  point.style.setProperty('--context-menu-height', `${box.height}px`);
};

const placeMenu = ({ menu, point }, { box, element }, viewport) => {
  const menuBlock = menu.scrollHeight + menu.offsetHeight - menu.clientHeight;
  const below = viewport.height - box.top - box.height - marginsFor(menu, SIDE_BELOW).block;
  const above = box.top - marginsFor(menu, SIDE_ABOVE).block;
  const roomBeside = Math.max(element.left, viewport.width - element.left - element.width);
  const beside = roomBeside - marginsFor(menu, SIDE_BESIDE).inline;
  const whole = viewport.height - marginsFor(menu, SIDE_OVER).block;
  const side = menuSide({ below, above, beside, whole, menuBlock, menuInline: menu.offsetWidth });
  if (side === SIDE_BESIDE) anchorAt(point, element);
  menu.dataset.side = side;
};

const swallowFollowUp = (pointerId) => {
  const onUp = (domEvent) => {
    if (domEvent.pointerId === pointerId) stop(domEvent);
  };
  const onFollowUp = (domEvent) => {
    if (domEvent.detail !== KEYBOARD_DETAIL) stop(domEvent);
  };
  const disarm = () => {
    window.removeEventListener('pointerup', onUp, CAPTURE);
    for (const type of FOLLOW_UP_EVENTS) window.removeEventListener(type, onFollowUp, CAPTURE);
    window.removeEventListener('pointerdown', disarm, CAPTURE);
    window.removeEventListener('keydown', disarm, CAPTURE);
  };
  window.addEventListener('pointerup', onUp, CAPTURE);
  for (const type of FOLLOW_UP_EVENTS) window.addEventListener(type, onFollowUp, CAPTURE);
  window.addEventListener('pointerdown', disarm, CAPTURE);
  window.addEventListener('keydown', disarm, CAPTURE);
};

const closeMenu = ({ restoreFocus }) => {
  if (!current) return;
  const { anchor, previous, listeners } = current;
  current = null;
  for (const [target, type, listener, options] of listeners) target.removeEventListener(type, listener, options);
  anchor.classList.remove(SOURCE_CLASS);
  const { menu } = parts;
  if (document.activeElement instanceof HTMLElement && menu.contains(document.activeElement)) {
    document.activeElement.blur();
  }
  if (menu.matches(':popover-open')) menu.hidePopover();
  menu.replaceChildren();
  delete menu.dataset.side;
  if (restoreFocus && previous instanceof HTMLElement && previous.isConnected) {
    previous.focus({ preventScroll: true });
  }
};

const focusItem = (menu, indexOf) => {
  const buttons = [...menu.querySelectorAll(ITEM_SELECTOR)];
  const index = buttons.indexOf(document.activeElement);
  const target = buttons.at(indexOf(index, buttons.length));
  target?.focus({ preventScroll: true });
};

const keyHandler = (menu) => (keyEvent) => {
  if (keyEvent.key === 'Escape') {
    stop(keyEvent);
    closeMenu({ restoreFocus: true });
    return;
  }
  const step = keyEvent.key === 'Tab' ? (keyEvent.shiftKey ? -1 : 1) : FOCUS_STEPS[keyEvent.key];
  if (step !== undefined) {
    stop(keyEvent);
    focusItem(menu, (index, count) => (index < 0 && step < 0 ? count - 1 : (index + step + count) % count));
    return;
  }
  const end = FOCUS_ENDS[keyEvent.key];
  if (end !== undefined) {
    stop(keyEvent);
    focusItem(menu, () => end);
  }
};

export const openContextMenu = ({ anchor, x, y, groups }) => {
  if (!(anchor instanceof Element)) throw new TypeError('A menu needs an anchor element');
  if (!anchor.isConnected) throw new RangeError('A menu anchor must be in the document');
  const hasPoint = x !== undefined || y !== undefined;
  if (hasPoint && !(Number.isFinite(x) && Number.isFinite(y))) {
    throw new RangeError('A menu point needs both x and y');
  }
  checkMenuGroups(groups);
  closeMenu({ restoreFocus: false });
  const { menu, point } = ensureParts();
  const items = new Map(groups.flat().map((item) => [item.id, item]));
  const checkable = [...items.values()].some(isCheckable);
  menu.replaceChildren(
    ...groups.map((group) =>
      html(
        'div',
        { class: 'context-menu-group', role: 'group' },
        group.map((item) => itemButton(item, checkable)),
      ),
    ),
  );
  const viewport = {
    width: document.documentElement.clientWidth,
    height: document.documentElement.clientHeight,
  };
  const rect = anchor.getBoundingClientRect();
  const boxes = {
    box: anchorBox({ rect, point: hasPoint ? { x, y } : null, viewport }),
    element: anchorBox({ rect, point: null, viewport }),
  };
  anchorAt(point, boxes.box);
  anchor.classList.add(SOURCE_CLASS);
  const session = {
    anchor,
    previous: document.activeElement,
    pressedInside: false,
    pressed: null,
    width: viewport.width,
    listeners: [],
  };
  current = session;
  menu.showPopover();
  placeMenu({ menu, point }, boxes, viewport);
  menu.focus({ preventScroll: true });

  const release = () => {
    session.pressed?.classList.remove(PRESSED_CLASS);
    session.pressed = null;
  };
  const onPointerDown = (pointerEvent) => {
    session.pressedInside = menu.contains(pointerEvent.target);
    if (session.pressedInside) {
      session.pressed = pointerEvent.target.closest(ITEM_SELECTOR);
      session.pressed?.classList.add(PRESSED_CLASS);
      return;
    }
    stop(pointerEvent);
    closeMenu({ restoreFocus: false });
    swallowFollowUp(pointerEvent.pointerId);
  };
  const onClick = (clickEvent) => {
    const button = clickEvent.target instanceof Element ? clickEvent.target.closest(ITEM_SELECTOR) : null;
    if (!button) return;
    stop(clickEvent);
    if (!session.pressedInside && clickEvent.detail !== KEYBOARD_DETAIL) return;
    const item = items.get(button.dataset.menuItem);
    closeMenu({ restoreFocus: false });
    item.run();
  };
  const onScroll = (scrollEvent) => {
    const scroller = scrollEvent.target;
    if (scroller instanceof Node && menu.contains(scroller)) return;
    if (!anchor.isConnected || scroller === document || (scroller instanceof Node && scroller.contains(anchor))) {
      closeMenu({ restoreFocus: false });
    }
  };
  const onResize = () => {
    if (document.documentElement.clientWidth !== session.width) closeMenu({ restoreFocus: false });
  };
  session.listeners = [
    [window, 'pointerdown', onPointerDown, CAPTURE],
    [window, 'pointerup', release, CAPTURE],
    [window, 'pointercancel', release, CAPTURE],
    [menu, 'click', onClick, BUBBLE],
    [window, 'keydown', keyHandler(menu), CAPTURE],
    [window, 'scroll', onScroll, CAPTURE],
    [window, 'resize', onResize, BUBBLE],
    [window, 'blur', () => closeMenu({ restoreFocus: false }), BUBBLE],
  ];
  for (const [target, type, listener, options] of session.listeners) {
    target.addEventListener(type, listener, options);
  }
};
