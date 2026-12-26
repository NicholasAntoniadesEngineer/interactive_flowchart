import {
  anchoredScrollLeft,
  resizedPixelsPerDay,
  storedPixelsPerDay,
} from './columnResize.js';
import { exceedsThreshold } from './dragMath.js';

const PRIMARY_BUTTON = 0;
const ESCAPE_KEY = 'Escape';
const BOUNDARY_SELECTOR = '[data-boundary-day]';
const RESIZING_CLASS = 'timeline-header--resizing';

const boundaryOf = (element) => ({
  day: Number(element.dataset.boundaryDay),
  cellStart: Number(element.dataset.cellStart),
});

export class ColumnResizer {
  #host;
  #actions;
  #preview;
  #scroller;
  #scale = null;
  #gesture = null;

  constructor({ host, actions, preview, scroller }) {
    this.#host = host;
    this.#actions = actions;
    this.#preview = preview;
    this.#scroller = scroller;
    host.addEventListener('pointerdown', (pointerEvent) => this.#begin(pointerEvent));
    host.addEventListener('pointermove', (pointerEvent) => this.#track(pointerEvent));
    host.addEventListener('pointerup', (pointerEvent) => this.#release(pointerEvent));
    host.addEventListener('pointercancel', (pointerEvent) => this.#abandon(pointerEvent));
    host.addEventListener('lostpointercapture', (pointerEvent) => this.#abandon(pointerEvent));
    host.addEventListener('dblclick', (mouseEvent) => this.#reset(mouseEvent));
  }

  attach(scale) {
    if (!this.#gesture) this.#scale = scale;
  }

  #escape = (keyEvent) => {
    if (keyEvent.key !== ESCAPE_KEY || !this.#gesture) return;
    keyEvent.preventDefault();
    keyEvent.stopPropagation();
    const { scrollLeft } = this.#gesture;
    this.#end();
    this.#preview(null);
    this.#scroller().scrollLeft = scrollLeft;
  };

  #begin(pointerEvent) {
    const element = pointerEvent.target.closest?.(BOUNDARY_SELECTOR);
    if (pointerEvent.button !== PRIMARY_BUTTON || !element || !this.#scale) return;
    pointerEvent.preventDefault();
    const boundary = boundaryOf(element);
    this.#gesture = {
      pointerId: pointerEvent.pointerId,
      originX: pointerEvent.clientX,
      cellStart: boundary.cellStart,
      cellDays: boundary.day - boundary.cellStart,
      scale: this.#scale,
      scrollLeft: this.#scroller().scrollLeft,
      pixelsPerDay: this.#scale.level.pixelsPerDay,
      active: false,
    };
  }

  #widthFor(pointerEvent) {
    const gesture = this.#gesture;
    return resizedPixelsPerDay({
      pixelsPerDay: gesture.scale.level.pixelsPerDay,
      cellDays: gesture.cellDays,
      deltaX: pointerEvent.clientX - gesture.originX,
    });
  }

  #track(pointerEvent) {
    const gesture = this.#gesture;
    if (!gesture || pointerEvent.pointerId !== gesture.pointerId) return;
    if (!gesture.active && !exceedsThreshold(pointerEvent.clientX - gesture.originX, 0)) return;
    if (!gesture.active) {
      gesture.active = true;
      this.#host.classList.add(RESIZING_CLASS);
      this.#host.setPointerCapture(gesture.pointerId);
      window.addEventListener('keydown', this.#escape, { capture: true });
    }
    const pixelsPerDay = this.#widthFor(pointerEvent);
    if (pixelsPerDay === gesture.pixelsPerDay) return;
    gesture.pixelsPerDay = pixelsPerDay;
    this.#preview(pixelsPerDay);
    this.#anchor(gesture.cellStart, pixelsPerDay);
  }

  #anchor(anchorDay, pixelsPerDay) {
    const gesture = this.#gesture;
    this.#scroller().scrollLeft = anchoredScrollLeft({
      scrollLeft: gesture.scrollLeft,
      anchorDay,
      scaleStart: gesture.scale.start,
      from: gesture.scale.level.pixelsPerDay,
      to: pixelsPerDay,
    });
  }

  #release(pointerEvent) {
    const gesture = this.#gesture;
    if (!gesture || pointerEvent.pointerId !== gesture.pointerId) return;
    this.#end();
    if (!gesture.active) return;
    this.#preview(null, { quiet: true });
    const { level } = gesture.scale;
    this.#actions.setPixelsPerDay(level.id, storedPixelsPerDay(gesture.pixelsPerDay, level.id));
  }

  #abandon(pointerEvent) {
    if (this.#gesture?.pointerId !== pointerEvent.pointerId) return;
    const { active } = this.#gesture;
    this.#end();
    if (active) this.#preview(null);
  }

  #end() {
    const gesture = this.#gesture;
    this.#gesture = null;
    this.#host.classList.remove(RESIZING_CLASS);
    window.removeEventListener('keydown', this.#escape, { capture: true });
    if (this.#host.hasPointerCapture(gesture.pointerId)) {
      this.#host.releasePointerCapture(gesture.pointerId);
    }
  }

  #reset(mouseEvent) {
    const element = mouseEvent.target.closest?.(BOUNDARY_SELECTOR);
    if (!element || !this.#scale) return;
    const scale = this.#scale;
    if (!scale.level.customWidth) return;
    const { day } = boundaryOf(element);
    const scrollLeft = this.#scroller().scrollLeft;
    this.#actions.setPixelsPerDay(scale.level.id, null);
    this.#scroller().scrollLeft = anchoredScrollLeft({
      scrollLeft,
      anchorDay: day,
      scaleStart: scale.start,
      from: scale.level.pixelsPerDay,
      to: scale.level.defaultPixelsPerDay,
    });
  }
}
