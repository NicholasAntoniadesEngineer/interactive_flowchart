import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { TAP_SLOP_PX } from '../src/view/inspector/sheetDetents.js';
import { LONG_PRESS_MS, beyondSlop, createHoldTracker, isHoldPointer } from '../src/view/longPress.js';

const FINGER = 7;
const OTHER_FINGER = 8;
const ORIGIN = Object.freeze({ x: 100, y: 200 });
const NUDGE = 3;
const SECONDARY_BUTTON = 2;
const ROW = Object.freeze({ id: 'row' });
const PLATFORM_HOLD_MS = 450;

const fakeTimers = () => {
  const pending = new Map();
  let nextId = 1;
  return {
    startTimer(run) {
      const id = nextId;
      nextId += 1;
      pending.set(id, run);
      return id;
    },
    stopTimer(id) {
      pending.delete(id);
    },
    elapse() {
      for (const [id, run] of [...pending]) {
        pending.delete(id);
        run();
      }
    },
    get running() {
      return pending.size;
    },
  };
};

const tracked = () => {
  const timers = fakeTimers();
  const holds = [];
  const tracker = createHoldTracker({
    startTimer: timers.startTimer,
    stopTimer: timers.stopTimer,
    onHold: (hold) => holds.push(hold),
  });
  return { tracker, timers, holds };
};

const press = (tracker, pointerId = FINGER) =>
  tracker.press({ pointerId, x: ORIGIN.x, y: ORIGIN.y, element: ROW });

describe('long press timing', () => {
  test('holds at 450 ms, the platform touch-and-hold delay', () => {
    assert.equal(LONG_PRESS_MS, PLATFORM_HOLD_MS);
  });

  test('accepts a primary touch or pen press only', () => {
    assert.equal(isHoldPointer({ pointerType: 'touch', isPrimary: true, button: 0 }), true);
    assert.equal(isHoldPointer({ pointerType: 'pen', isPrimary: true, button: 0 }), true);
    assert.equal(isHoldPointer({ pointerType: 'mouse', isPrimary: true, button: 0 }), false);
    assert.equal(isHoldPointer({ pointerType: 'touch', isPrimary: false, button: 0 }), false);
    assert.equal(isHoldPointer({ pointerType: 'pen', isPrimary: true, button: SECONDARY_BUTTON }), false);
  });

  test('allows movement up to the tap slop', () => {
    assert.equal(beyondSlop(ORIGIN, { x: ORIGIN.x + TAP_SLOP_PX, y: ORIGIN.y }), false);
    assert.equal(beyondSlop(ORIGIN, { x: ORIGIN.x, y: ORIGIN.y + TAP_SLOP_PX + 1 }), true);
    assert.equal(beyondSlop(ORIGIN, { x: ORIGIN.x + TAP_SLOP_PX, y: ORIGIN.y + TAP_SLOP_PX }), true);
  });
});

describe('hold tracker', () => {
  test('a press marks its element pending and fires the hold when the timer runs', () => {
    const { tracker, timers, holds } = tracked();
    press(tracker);
    assert.equal(tracker.pendingElement, ROW);
    assert.equal(tracker.holding, false);
    timers.elapse();
    assert.deepEqual(holds, [{ element: ROW, x: ORIGIN.x, y: ORIGIN.y }]);
    assert.equal(tracker.pendingElement, null);
    assert.equal(tracker.holding, true);
  });

  test('reports the latest point inside the slop', () => {
    const { tracker, timers, holds } = tracked();
    press(tracker);
    tracker.move({ pointerId: FINGER, x: ORIGIN.x + NUDGE, y: ORIGIN.y - NUDGE });
    timers.elapse();
    assert.deepEqual(holds, [{ element: ROW, x: ORIGIN.x + NUDGE, y: ORIGIN.y - NUDGE }]);
  });

  test('moving past the slop cancels the hold so a pan never opens a menu', () => {
    const { tracker, timers, holds } = tracked();
    press(tracker);
    tracker.move({ pointerId: FINGER, x: ORIGIN.x, y: ORIGIN.y + TAP_SLOP_PX + 1 });
    assert.equal(timers.running, 0);
    assert.equal(tracker.pendingElement, null);
    timers.elapse();
    assert.deepEqual(holds, []);
    assert.equal(tracker.release(FINGER), false);
  });

  test('a second finger cancels a pending hold', () => {
    const { tracker, timers, holds } = tracked();
    press(tracker);
    tracker.interrupt();
    assert.equal(timers.running, 0);
    timers.elapse();
    assert.deepEqual(holds, []);
  });

  test('a release before the delay is a plain tap and is not swallowed', () => {
    const { tracker, timers, holds } = tracked();
    press(tracker);
    assert.equal(tracker.release(FINGER), false);
    assert.equal(timers.running, 0);
    assert.equal(tracker.swallowing, false);
    assert.deepEqual(holds, []);
  });

  test('swallows the release and the click that follow a completed hold', () => {
    const { tracker, timers } = tracked();
    press(tracker);
    timers.elapse();
    assert.equal(tracker.swallowing, true);
    assert.equal(tracker.release(FINGER), true);
    assert.equal(tracker.holding, false);
    assert.equal(tracker.swallowing, true);
  });

  test('stops swallowing at the next press', () => {
    const { tracker, timers } = tracked();
    press(tracker);
    timers.elapse();
    tracker.release(FINGER);
    tracker.interrupt();
    assert.equal(tracker.swallowing, false);
    press(tracker);
    assert.equal(tracker.swallowing, false);
    assert.equal(tracker.pendingElement, ROW);
  });

  test('ignores other pointers', () => {
    const { tracker, timers, holds } = tracked();
    press(tracker);
    tracker.move({ pointerId: OTHER_FINGER, x: ORIGIN.x + TAP_SLOP_PX * TAP_SLOP_PX, y: ORIGIN.y });
    assert.equal(tracker.release(OTHER_FINGER), false);
    tracker.abort(OTHER_FINGER);
    timers.elapse();
    assert.equal(holds.length, 1);
  });

  test('keeps a completed hold when a second finger lands', () => {
    const { tracker, timers } = tracked();
    press(tracker);
    timers.elapse();
    tracker.interrupt();
    assert.equal(tracker.holding, true);
  });

  test('a cancelled pointer after a hold still swallows its click', () => {
    const { tracker, timers } = tracked();
    press(tracker);
    timers.elapse();
    tracker.abort(FINGER);
    assert.equal(tracker.holding, false);
    assert.equal(tracker.swallowing, true);
  });

  test('a cancelled pointer before the delay drops the hold', () => {
    const { tracker, timers, holds } = tracked();
    press(tracker);
    tracker.abort(FINGER);
    timers.elapse();
    assert.deepEqual(holds, []);
    assert.equal(tracker.swallowing, false);
  });
});
