import { isPhoneShell } from '../../app/shellClass.js';
import { removeDependency, resetLinkRoute } from '../../domain/chartEdits.js';
import { openContextMenu } from '../contextMenu.js';
import { LONG_PRESS_MS, beyondSlop } from '../longPress.js';
import { createChangeReporter } from '../taskMenu.js';
import { half, rowAtOffset, taskGeometry } from './barGeometry.js';
import { axisDecided, edgeScrollStep, exceedsThreshold, isVerticalDrag, verticalScrollStep } from './dragMath.js';
import { GESTURE_MODES, endPreview } from './gestureModes.js';
import { linkMenuGroups } from './linkMenu.js';

const PRIMARY_BUTTON = 0;
const DOUBLE_CLICK = 2;
const ESCAPE_KEY = 'Escape';
const MOUSE_POINTER = 'mouse';
const TOUCH_POINTER = 'touch';
const BROWSE_MODE = 'browse';
const PASSTHROUGH_SELECTOR = 'button';
const ACTIVATION_KEYS = new Set(['Enter', ' ']);
const REMOVAL_KEYS = new Set(['Delete', 'Backspace']);
const TASK_SELECTOR = '[data-task-id]';
const LINK_SELECTOR = '[data-successor-id]';
const HANDLE_SELECTOR = '[data-handle]';
const LIFTED_CLASS = 'timeline-bar--lifted';
const EDGE_SCROLL_MODES = new Set(['move', 'resize']);
const VERTICAL_MODES = new Set(['reorder', 'regroup']);
const CAPTURE = Object.freeze({ capture: true });
const PASSIVE = Object.freeze({ passive: true });
const ORIGIN = Object.freeze({ x: 0, y: 0 });

const WAITING = 'waiting';
const HELD = 'held';
const LIFTED = 'lifted';
const LINK_HELD = 'link-held';
const DROPPED = 'dropped';
const READY = 'ready';
const ACTIVE = 'active';

const focusQuietly = (element) => element.focus({ preventScroll: true });

const lengthOf = (value) => {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) throw new Error(`Board scroll padding "${value}" is not a length`);
  return parsed;
};

const modifiersOf = (pointerEvent) =>
  Object.freeze({
    extend: pointerEvent.metaKey || pointerEvent.ctrlKey,
    range: pointerEvent.shiftKey,
    add: pointerEvent.shiftKey || pointerEvent.metaKey || pointerEvent.ctrlKey,
  });

const taskElement = (canvas, taskId) =>
  canvas.querySelector(`${TASK_SELECTOR}[data-task-id="${CSS.escape(taskId)}"]`);

const focusTarget = (canvas, focusKey) =>
  canvas.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`);

const addRequestFor = (row) => {
  if (row.kind === 'phase') return { phaseId: row.id };
  return row.hasChildren ? { parentId: row.id } : { afterTaskId: row.id };
};

const holdRequired = ({ pointerType, lifts }, bar, selected) => {
  if (pointerType === MOUSE_POINTER) return false;
  if (lifts) return true;
  return !bar || !selected;
};

const holdBroken = (gesture, pointer) =>
  gesture.lifts
    ? beyondSlop(ORIGIN, { x: pointer.travelX, y: pointer.travelY })
    : exceedsThreshold(pointer.travelX, pointer.travelY);

export class DragController {
  #host;
  #actions;
  #readout;
  #touch;
  #report;
  #scroller;
  #viewport;
  #frame = null;
  #gesture = null;

  constructor({ host, actions, readout, touch, feedback, scroller, viewport }) {
    this.#host = host;
    this.#actions = actions;
    this.#readout = readout;
    this.#touch = touch;
    this.#scroller = scroller;
    this.#viewport = viewport;
    this.#report = createChangeReporter({ getViewModel: () => this.#frame.viewModel, feedback });
    host.addEventListener('pointerdown', (pointerEvent) => this.#begin(pointerEvent));
    host.addEventListener('pointermove', (pointerEvent) => this.#track(pointerEvent));
    host.addEventListener('pointerup', (pointerEvent) => this.#release(pointerEvent));
    host.addEventListener('pointercancel', (pointerEvent) => this.#abandon(pointerEvent));
    host.addEventListener('lostpointercapture', (pointerEvent) => this.#abandon(pointerEvent));
    host.addEventListener('mousedown', (mouseEvent) => this.#addAt(mouseEvent));
    host.addEventListener('keydown', (keyEvent) => this.#key(keyEvent));
    host.addEventListener('touchmove', (touchEvent) => this.#holdScroll(touchEvent), { passive: false });
    host.addEventListener('contextmenu', (menuEvent) => this.#holdMenu(menuEvent));
  }

  attach({ viewModel, canvas, overlay, sizes }) {
    if (this.#gesture?.phase === ACTIVE) this.cancel();
    this.#frame = { viewModel, canvas, overlay, sizes, host: this.#host, readout: this.#readout };
    this.#rebind();
  }

  cancel() {
    if (this.#gesture) this.#finish();
  }

  get busy() {
    return this.#gesture !== null;
  }

  #compact() {
    return isPhoneShell(this.#frame.viewModel.shellClass);
  }

  #browsing() {
    return this.#touch.mode().kind === BROWSE_MODE;
  }

  #rebind() {
    const gesture = this.#gesture;
    if (!gesture?.element) return;
    if (!gesture.taskId) {
      gesture.element = focusTarget(this.#frame.canvas, gesture.element.dataset.focusKey);
      if (!gesture.element) this.cancel();
      return;
    }
    const element = taskElement(this.#frame.canvas, gesture.taskId);
    if (!element) {
      this.cancel();
      return;
    }
    Object.assign(gesture, this.#taskGesture(element, gesture.mode));
    if (gesture.phase === LIFTED) element.classList.add(LIFTED_CLASS);
  }

  #followScroll = () => {
    const gesture = this.#gesture;
    if (gesture?.phase !== ACTIVE || !VERTICAL_MODES.has(gesture.mode) || !gesture.pointer) return;
    this.#update(gesture, this.#pointerAt(gesture, gesture.pointer));
  };

  #escape = (keyEvent) => {
    if (keyEvent.key !== ESCAPE_KEY) return;
    keyEvent.preventDefault();
    keyEvent.stopPropagation();
    this.cancel();
  };

  #pointOf({ clientX, clientY }) {
    const box = this.#frame.canvas.getBoundingClientRect();
    return { x: clientX - box.left, y: clientY - box.top };
  }

  #pointerAt(gesture, { clientX, clientY }) {
    const point = this.#pointOf({ clientX, clientY });
    const travelX = clientX - gesture.originX;
    const travelY = clientY - gesture.originY;
    return Object.freeze({
      deltaX: travelX + this.#scroller().scrollLeft - gesture.originScroll,
      deltaY: travelY,
      travelX,
      travelY,
      x: point.x,
      y: point.y,
      clientX,
      clientY,
    });
  }

  #taskGesture(element, mode) {
    const { viewModel, sizes } = this.#frame;
    const taskId = element.dataset.taskId;
    const row = viewModel.rows.find((candidate) => candidate.kind === 'task' && candidate.id === taskId);
    const span = viewModel.schedule.tasks.get(taskId);
    const geometry = taskGeometry({ task: row.task, span, row, scale: viewModel.scale, sizes });
    return { mode, element, taskId, row, span, geometry };
  }

  #capture(pointerId) {
    this.#host.setPointerCapture(pointerId);
    window.addEventListener('keydown', this.#escape, CAPTURE);
  }

  #holdScroll(touchEvent) {
    const phase = this.#gesture?.phase;
    if (phase === ACTIVE || phase === LIFTED) touchEvent.preventDefault();
  }

  #holdMenu(menuEvent) {
    if (this.#gesture?.pointerType === TOUCH_POINTER) {
      menuEvent.preventDefault();
      return;
    }
    const link = menuEvent.target.closest?.(LINK_SELECTOR);
    if (!link || !this.#frame || !this.#bendable(link)) return;
    menuEvent.preventDefault();
    this.cancel();
    this.#openLinkMenu(link, menuEvent);
  }

  #openLinkMenu(link, { clientX, clientY }) {
    const { predecessorId, successorId } = link.dataset;
    const groups = linkMenuGroups({
      viewModel: this.#frame.viewModel,
      sizes: this.#frame.sizes,
      link: { predecessorId, successorId },
      pointer: this.#pointOf({ clientX, clientY }),
      actions: this.#actions,
      removeLink: () => this.#removeLink(link),
    });
    openContextMenu({ anchor: link, x: clientX, y: clientY, groups });
  }

  #awaitHold(gesture) {
    gesture.pressTimer = setTimeout(() => {
      if (this.#gesture === gesture && gesture.phase === WAITING) this.#hold(gesture);
    }, LONG_PRESS_MS);
  }

  #hold(gesture) {
    if (gesture.mode === 'arrow') {
      this.#capture(gesture.pointerId);
      gesture.phase = this.#bendable(gesture.element) ? LINK_HELD : WAITING;
      return;
    }
    if (gesture.lifts && gesture.taskId) {
      this.#capture(gesture.pointerId);
      if (this.#frame.viewModel.selectedTaskIds.has(gesture.taskId)) {
        gesture.phase = LIFTED;
        gesture.element.classList.add(LIFTED_CLASS);
        return;
      }
      gesture.phase = HELD;
      if (this.#browsing()) this.#actions.selectTask(gesture.taskId);
      return;
    }
    gesture.phase = ACTIVE;
    this.#capture(gesture.pointerId);
    GESTURE_MODES[gesture.mode].begin(gesture, this.#frame);
  }

  #begin(pointerEvent) {
    if (pointerEvent.pointerType === TOUCH_POINTER && !pointerEvent.isPrimary) {
      this.cancel();
      return;
    }
    if (pointerEvent.button !== PRIMARY_BUTTON || !this.#frame) return;
    if (!this.#host.contains(pointerEvent.target)) return;
    if (pointerEvent.target.closest(PASSTHROUGH_SELECTOR)) return;
    this.cancel();
    const { pointerType } = pointerEvent;
    const origin = {
      pointerId: pointerEvent.pointerId,
      pointerType,
      lifts: pointerType === TOUCH_POINTER && this.#compact(),
      originX: pointerEvent.clientX,
      originY: pointerEvent.clientY,
      originScroll: this.#scroller().scrollLeft,
      point: this.#pointOf(pointerEvent),
      modifiers: modifiersOf(pointerEvent),
      phase: READY,
      pressTimer: null,
      scrollFrame: 0,
      pointer: null,
    };
    const bar = pointerEvent.target.closest(TASK_SELECTOR);
    const link = pointerEvent.target.closest(LINK_SELECTOR);
    if (link && !bar) {
      this.#gesture = { ...origin, mode: 'arrow', element: link };
      if (pointerType !== MOUSE_POINTER) this.#wait(this.#gesture);
      return;
    }
    if (!bar) {
      const mode = this.#compact() ? null : 'marquee';
      const row = mode ? rowAtOffset(this.#frame.viewModel.rows, origin.point.y) : null;
      this.#gesture = { ...origin, mode, element: null, phaseId: row?.kind === 'phase' ? row.id : null };
      if (mode && holdRequired(origin, null, false)) this.#wait(this.#gesture);
      return;
    }
    const selected = this.#frame.viewModel.selectedTaskIds.has(bar.dataset.taskId);
    const handle = pointerEvent.target.closest(HANDLE_SELECTOR);
    const direct = handle !== null && (pointerType === MOUSE_POINTER || selected);
    this.#gesture = { ...origin, ...this.#taskGesture(bar, direct ? handle.dataset.handle : 'move') };
    if (!direct && holdRequired(origin, bar, selected)) this.#wait(this.#gesture);
    else this.#capture(pointerEvent.pointerId);
  }

  #wait(gesture) {
    gesture.phase = WAITING;
    this.#awaitHold(gesture);
  }

  #track(pointerEvent) {
    const gesture = this.#gesture;
    if (!gesture || pointerEvent.pointerId !== gesture.pointerId) return;
    const pointer = this.#pointerAt(gesture, pointerEvent);
    if (gesture.phase !== ACTIVE && !this.#activate(gesture, pointer)) return;
    this.#update(gesture, pointer);
    if (this.#compact()) this.#edgeScroll(gesture);
    else if (VERTICAL_MODES.has(gesture.mode)) this.#verticalScroll(gesture);
  }

  #activate(gesture, pointer) {
    if (gesture.phase === DROPPED) return false;
    if (gesture.phase === LINK_HELD) {
      if (!exceedsThreshold(pointer.travelX, pointer.travelY)) return false;
      gesture.mode = 'bend';
      gesture.phase = ACTIVE;
      GESTURE_MODES.bend.begin(gesture, this.#frame);
      return true;
    }
    if (gesture.phase === WAITING || gesture.phase === HELD) {
      if (!holdBroken(gesture, pointer)) return false;
      if (gesture.phase === HELD) gesture.phase = DROPPED;
      else this.cancel();
      return false;
    }
    if (!exceedsThreshold(pointer.travelX, pointer.travelY)) return false;
    if (this.#axisChoice(gesture) && !axisDecided(pointer.travelX, pointer.travelY)) return false;
    gesture.mode = this.#axisMode(gesture, pointer);
    if (gesture.mode === 'arrow' && this.#bendable(gesture.element)) gesture.mode = 'bend';
    if (!GESTURE_MODES[gesture.mode]) {
      this.cancel();
      return false;
    }
    if (!gesture.taskId) this.#capture(gesture.pointerId);
    gesture.phase = ACTIVE;
    GESTURE_MODES[gesture.mode].begin(gesture, this.#frame);
    if (VERTICAL_MODES.has(gesture.mode)) this.#scroller().addEventListener('scroll', this.#followScroll, PASSIVE);
    return true;
  }

  #bendable(link) {
    return this.#browsing() && Boolean(link?.dataset.successorId);
  }

  #axisChoice(gesture) {
    if (this.#compact() || !this.#browsing()) return null;
    const { selectedTaskIds } = this.#frame.viewModel;
    const many = selectedTaskIds.has(gesture.taskId) && selectedTaskIds.size > 1;
    if (gesture.mode === 'move' && !many) return 'reorder';
    if (gesture.mode === 'marquee' && gesture.phaseId) return 'regroup';
    return null;
  }

  #axisMode(gesture, pointer) {
    const vertical = this.#axisChoice(gesture);
    return vertical && isVerticalDrag(pointer.travelX, pointer.travelY) ? vertical : gesture.mode;
  }

  #update(gesture, pointer) {
    gesture.pointer = pointer;
    GESTURE_MODES[gesture.mode].update(gesture, this.#frame, pointer);
  }

  #edgeScroll(gesture) {
    if (gesture.scrollFrame !== 0 || !EDGE_SCROLL_MODES.has(gesture.mode)) return;
    const step = () => {
      gesture.scrollFrame = 0;
      if (this.#gesture !== gesture) return;
      const { start, end } = this.#viewport();
      const { clientX, travelX } = gesture.pointer;
      const delta = edgeScrollStep({ x: clientX, travel: travelX, start, end });
      if (delta === 0) return;
      const scroller = this.#scroller();
      const before = scroller.scrollLeft;
      scroller.scrollLeft = before + delta;
      if (scroller.scrollLeft === before) return;
      this.#update(gesture, this.#pointerAt(gesture, gesture.pointer));
      gesture.scrollFrame = requestAnimationFrame(step);
    };
    gesture.scrollFrame = requestAnimationFrame(step);
  }

  #verticalScroll(gesture) {
    if (gesture.scrollFrame !== 0) return;
    const step = () => {
      gesture.scrollFrame = 0;
      if (this.#gesture !== gesture) return;
      const board = this.#scroller();
      const box = board.getBoundingClientRect();
      const delta = verticalScrollStep({
        y: gesture.pointer.clientY,
        start: box.top + this.#frame.viewModel.metrics.headerHeight,
        end: box.bottom,
      });
      if (delta === 0) return;
      const before = board.scrollTop;
      board.scrollTop = before + delta;
      if (board.scrollTop === before) return;
      this.#update(gesture, this.#pointerAt(gesture, gesture.pointer));
      gesture.scrollFrame = requestAnimationFrame(step);
    };
    gesture.scrollFrame = requestAnimationFrame(step);
  }

  #release(pointerEvent) {
    const gesture = this.#gesture;
    if (!gesture || pointerEvent.pointerId !== gesture.pointerId) return;
    this.#finish();
    if (gesture.phase === DROPPED) return;
    if (gesture.phase === ACTIVE) {
      this.#commit(gesture);
      return;
    }
    if (gesture.phase === LINK_HELD) {
      this.#openLinkMenu(gesture.element, pointerEvent);
      return;
    }
    if (gesture.phase === LIFTED || (gesture.phase === HELD && this.#browsing())) {
      if (this.#compact() && this.#browsing()) this.#openMenu(gesture, pointerEvent.clientX);
      return;
    }
    this.#select(gesture);
  }

  #openMenu(gesture, x) {
    const { taskId } = gesture;
    this.#keepClearOfSheet(gesture.element);
    requestAnimationFrame(() => {
      const anchor = taskElement(this.#frame.canvas, taskId);
      if (!anchor || !this.#browsing()) return;
      const box = anchor.getBoundingClientRect();
      this.#touch.menu({ taskId, anchor, x, y: box.top + half(box.height) });
    });
  }

  #keepClearOfSheet(element) {
    const board = this.#scroller();
    const visibleBottom =
      board.getBoundingClientRect().top +
      board.clientTop +
      board.clientHeight -
      lengthOf(getComputedStyle(board).scrollPaddingBlockEnd);
    const overlap = Math.ceil(element.getBoundingClientRect().bottom - visibleBottom);
    if (overlap > 0) board.scrollTop += overlap;
  }

  #commit(gesture) {
    if (gesture.taskId && !this.#frame.viewModel.selectedTaskIds.has(gesture.taskId)) {
      this.#actions.selectTask(gesture.taskId);
    }
    const mode = GESTURE_MODES[gesture.mode];
    const message = mode.message(gesture);
    if (message === null) mode.commit(gesture, this.#actions);
    else this.#report(() => mode.commit(gesture, this.#actions), message);
  }

  #abandon(pointerEvent) {
    if (this.#gesture?.pointerId === pointerEvent.pointerId) this.cancel();
  }

  #finish() {
    const gesture = this.#gesture;
    this.#gesture = null;
    clearTimeout(gesture.pressTimer);
    cancelAnimationFrame(gesture.scrollFrame);
    window.removeEventListener('keydown', this.#escape, CAPTURE);
    this.#scroller().removeEventListener('scroll', this.#followScroll, PASSIVE);
    gesture.element?.classList.remove(LIFTED_CLASS);
    if (gesture.phase === ACTIVE) endPreview(gesture, this.#frame);
    if (this.#host.hasPointerCapture(gesture.pointerId)) {
      this.#host.releasePointerCapture(gesture.pointerId);
    }
  }

  #select(gesture) {
    if (gesture.mode === 'arrow') {
      if (gesture.element) focusQuietly(gesture.element);
      this.#actions.selectTask(gesture.element.dataset.successorId);
      return;
    }
    if (gesture.taskId) {
      if (this.#touch.pick(gesture.taskId)) return;
      focusQuietly(gesture.element);
      this.#actions.selectTask(gesture.taskId, {
        extend: gesture.modifiers.extend,
        range: gesture.modifiers.range,
      });
      return;
    }
    if (this.#browsing() && !gesture.modifiers.add) this.#actions.clearSelection();
  }

  #addAt(mouseEvent) {
    if (mouseEvent.detail !== DOUBLE_CLICK || mouseEvent.button !== PRIMARY_BUTTON) return;
    if (!this.#frame || this.#compact() || !this.#host.contains(mouseEvent.target)) return;
    const link = mouseEvent.target.closest(LINK_SELECTOR);
    if (link && !mouseEvent.target.closest(TASK_SELECTOR)) {
      if (this.#bendable(link)) this.#resetBend(link);
      return;
    }
    if (mouseEvent.target.closest(`${TASK_SELECTOR}, ${LINK_SELECTOR}`)) return;
    const row = rowAtOffset(this.#frame.viewModel.rows, this.#pointOf(mouseEvent).y);
    if (!row) return;
    this.#actions.addTask(addRequestFor(row));
  }

  #key(keyEvent) {
    const link = keyEvent.target.closest?.(LINK_SELECTOR);
    const bar = keyEvent.target.closest?.(TASK_SELECTOR);
    if ((link || bar) && REMOVAL_KEYS.has(keyEvent.key)) {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      if (link) this.#removeLink(link);
      else this.#removeTask(bar.dataset.taskId);
      return;
    }
    if (!ACTIVATION_KEYS.has(keyEvent.key) || keyEvent.repeat) return;
    const taskId = link?.dataset.successorId ?? bar?.dataset.taskId;
    if (!taskId) return;
    keyEvent.preventDefault();
    this.#actions.selectTask(taskId);
  }

  #removeTask(taskId) {
    const { selectedTaskIds } = this.#frame.viewModel;
    if (selectedTaskIds.has(taskId) && selectedTaskIds.size > 1) {
      this.#actions.deleteTasks([...selectedTaskIds]);
      return;
    }
    this.#actions.deleteTask(taskId);
  }

  #resetBend(link) {
    const { predecessorId, successorId } = link.dataset;
    this.#actions.edit('Reset route', (chart) => resetLinkRoute(chart, predecessorId, successorId));
  }

  #removeLink(link) {
    const { predecessorId, successorId } = link.dataset;
    const successorBar = taskElement(this.#host, successorId);
    if (successorBar) focusQuietly(successorBar);
    this.#actions.selectTask(successorId);
    this.#actions.edit('Remove link', (chart) => removeDependency(chart, successorId, predecessorId));
  }
}
