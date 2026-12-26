import { html } from '../dom.js';
import { createKeyboardLift } from './keyboardLift.js';
import {
  createVelocityTracker,
  DETENT_FULL,
  DETENT_HALF,
  DISMISS,
  dragHeight,
  releaseTarget,
  TAP_SLOP_PX,
  toggledDetent,
} from './sheetDetents.js';

const PANEL_SELECTOR = '.inspector-panel';
const PEEK_SELECTOR = '.inspector-peek';
const MODE_PROPERTY = '--inspector-mode';
const SHEET_MODE = 'sheet';
const HALF_PROPERTY = '--inspector-sheet-half';
const FULL_PROPERTY = '--inspector-sheet-full';
const DRAG_PROPERTY = '--inspector-sheet-drag';
const ROOM_PROPERTY = '--inspector-sheet-room';
const PEEK_PROPERTY = '--inspector-sheet-peek-block';
const PUBLISHED_PROPERTY = '--sheet-block-size';
const PRIMARY_BUTTON = 0;
const KEY_DETENTS = Object.freeze({ ArrowUp: DETENT_FULL, ArrowDown: DETENT_HALF });

const pixelsOf = (style, property) => Number.parseFloat(style.getPropertyValue(property));

const px = (value) => `${Math.round(value)}px`;

export const isSheet = (panel) =>
  getComputedStyle(panel).getPropertyValue(MODE_PROPERTY).trim() === SHEET_MODE;

const visibleBlockSize = (host) => {
  const box = host.getBoundingClientRect();
  return Math.max(0, Math.min(box.height, window.innerHeight - box.top));
};

const coveredPane = (host) => {
  const pane = host.previousElementSibling;
  if (!pane) throw new Error('Inspector sheet has no pane to cover');
  return pane;
};

export const createInspectorSheet = ({ host, onDismiss }) => {
  let detent = DETENT_HALF;
  let gesture = null;
  let dragged = false;
  let published = null;
  let frame = 0;
  let observedPeek = null;

  const panelOf = () => host.querySelector(PANEL_SELECTOR);

  const keyboard = createKeyboardLift({
    host,
    isActive: () => {
      const panel = panelOf();
      return Boolean(panel) && isSheet(panel);
    },
    onChange: () => schedulePublish(),
  });

  const roomAbove = () =>
    coveredPane(host).getBoundingClientRect().height -
    pixelsOf(getComputedStyle(host), 'padding-block-end') -
    keyboard.lift();

  const fit = (panel) => {
    panel.style.setProperty(ROOM_PROPERTY, px(roomAbove()));
    const peek = panel.querySelector(PEEK_SELECTOR);
    if (peek) panel.style.setProperty(PEEK_PROPERTY, px(peek.getBoundingClientRect().height));
  };

  const endDrag = (panel) => {
    delete panel.dataset.dragging;
    panel.style.removeProperty(DRAG_PROPERTY);
  };

  const publish = () => {
    frame = 0;
    const panel = panelOf();
    if (panel) fit(panel);
    const size = px(panel && isSheet(panel) ? visibleBlockSize(host) : 0);
    if (size === published) return;
    published = size;
    document.documentElement.style.setProperty(PUBLISHED_PROPERTY, size);
  };

  const schedulePublish = () => {
    if (frame === 0) frame = requestAnimationFrame(publish);
  };

  const hold = (panel, length) => {
    panel.dataset.dragging = '';
    panel.style.setProperty(DRAG_PROPERTY, px(length));
  };

  const heightAt = (panel, length) => {
    hold(panel, length);
    return panel.getBoundingClientRect().height;
  };

  const showDetent = (panel, grabber) => {
    panel.dataset.detent = detent;
    grabber?.setAttribute('aria-expanded', String(detent === DETENT_FULL));
  };

  const setDetent = (next) => {
    detent = next;
    const panel = panelOf();
    if (panel) showDetent(panel, panel.querySelector('.inspector-grabber'));
  };

  const onPointerDown = (event) => {
    const panel = panelOf();
    if (!event.isPrimary || event.button !== PRIMARY_BUTTON || !panel || !isSheet(panel)) return;
    const style = getComputedStyle(panel);
    const startHeight = panel.getBoundingClientRect().height;
    const half = heightAt(panel, pixelsOf(style, HALF_PROPERTY));
    const full = heightAt(panel, pixelsOf(style, FULL_PROPERTY));
    hold(panel, startHeight);
    gesture = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight,
      half,
      full,
      height: null,
      tracker: createVelocityTracker(),
    };
    dragged = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event) => {
    const panel = panelOf();
    if (!gesture || event.pointerId !== gesture.pointerId || !panel) return;
    if (!dragged && Math.abs(event.clientY - gesture.startY) < TAP_SLOP_PX) return;
    dragged = true;
    event.preventDefault();
    gesture.height = dragHeight({ ...gesture, y: event.clientY });
    gesture.tracker.add(event.timeStamp, gesture.height);
    hold(panel, gesture.height);
  };

  const onPointerUp = (event) => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const finished = gesture;
    gesture = null;
    const panel = panelOf();
    if (!panel) return;
    endDrag(panel);
    if (!dragged || finished.height === null) return;
    const target = releaseTarget({
      height: finished.height,
      velocity: finished.tracker.velocityAt(event.timeStamp),
      half: finished.half,
      full: finished.full,
    });
    if (target === DISMISS) {
      detent = DETENT_HALF;
      onDismiss();
      return;
    }
    setDetent(target);
  };

  const onPointerCancel = () => {
    gesture = null;
    dragged = false;
    const panel = panelOf();
    if (panel) endDrag(panel);
  };

  const onClick = (event) => {
    if (dragged && event.detail !== 0) {
      dragged = false;
      return;
    }
    setDetent(toggledDetent(detent));
  };

  const onKeyDown = (event) => {
    const next = KEY_DETENTS[event.key];
    if (!next) return;
    event.preventDefault();
    setDetent(next);
  };

  const observer = new ResizeObserver(schedulePublish);
  observer.observe(host);
  observer.observe(coveredPane(host));
  schedulePublish();

  const watchPeek = (panel) => {
    const peek = panel.querySelector(PEEK_SELECTOR);
    if (peek === observedPeek) return;
    if (observedPeek) observer.unobserve(observedPeek);
    observedPeek = peek;
    if (peek) observer.observe(peek);
  };

  return {
    grabber: () =>
      html(
        'button',
        {
          type: 'button',
          name: 'sheet-detent',
          className: 'inspector-grabber',
          'aria-label': 'Resize the task editor',
          'data-tip': 'Drag or tap to resize the task editor',
          onPointerdown: onPointerDown,
          onPointermove: onPointerMove,
          onPointerup: onPointerUp,
          onPointercancel: onPointerCancel,
          onClick,
          onKeydown: onKeyDown,
        },
        html('span', { className: 'inspector-grabber-bar' }),
      ),
    decorate(panel) {
      fit(panel);
      watchPeek(panel);
      showDetent(panel, panel.querySelector('.inspector-grabber'));
      schedulePublish();
    },
    reset() {
      detent = DETENT_HALF;
    },
  };
};
