import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  createVelocityTracker,
  DETENT_FULL,
  DETENT_HALF,
  DISMISS,
  dragHeight,
  releaseTarget,
  toggledDetent,
} from '../src/view/inspector/sheetDetents.js';

const HALF = 400;
const FULL = 760;
const START_Y = 500;
const STILL = 0;
const FAST_DOWN = -3;
const FAST_UP = 3;
const GENTLE_DOWN = -1;
const QUARTER = 4;
const STEP_MS = 16;
const STEP_PX = 32;
const STALE_MS = 500;
const STEPS = 10;
const HOLD_MS = 150;

describe('inspector sheet detents', () => {
  test('tap toggles between half and full', () => {
    assert.equal(toggledDetent(DETENT_HALF), DETENT_FULL);
    assert.equal(toggledDetent(DETENT_FULL), DETENT_HALF);
  });

  test('drag height follows the finger and stays within the sheet', () => {
    const drag = (y) => dragHeight({ startHeight: HALF, startY: START_Y, y, full: FULL });
    assert.equal(drag(START_Y - STEP_PX), HALF + STEP_PX);
    assert.equal(drag(START_Y + STEP_PX), HALF - STEP_PX);
    assert.equal(drag(START_Y - FULL), FULL);
    assert.equal(drag(START_Y + FULL), 0);
  });

  test('a slow release snaps to the nearest detent', () => {
    const release = (height) => releaseTarget({ height, velocity: STILL, half: HALF, full: FULL });
    assert.equal(release(HALF + STEP_PX), DETENT_HALF);
    assert.equal(release(FULL - STEP_PX), DETENT_FULL);
  });

  test('dragging down past the half detent dismisses', () => {
    assert.equal(releaseTarget({ height: HALF / QUARTER, velocity: STILL, half: HALF, full: FULL }), DISMISS);
    assert.equal(releaseTarget({ height: HALF - STEP_PX, velocity: FAST_DOWN, half: HALF, full: FULL }), DISMISS);
  });

  test('a fling carries the sheet to the detent it points at', () => {
    assert.equal(releaseTarget({ height: HALF + STEP_PX, velocity: FAST_UP, half: HALF, full: FULL }), DETENT_FULL);
    assert.equal(releaseTarget({ height: FULL - STEP_PX, velocity: GENTLE_DOWN, half: HALF, full: FULL }), DETENT_HALF);
  });

  test('velocity uses recent samples only', () => {
    const tracker = createVelocityTracker();
    assert.equal(tracker.velocityAt(0), 0);
    tracker.add(0, HALF);
    tracker.add(STALE_MS, HALF);
    tracker.add(STALE_MS + STEP_MS, HALF + STEP_PX);
    assert.equal(tracker.velocityAt(STALE_MS + STEP_MS), STEP_PX / STEP_MS);
  });

  test('a pause before lifting cancels the fling', () => {
    const tracker = createVelocityTracker();
    for (let step = 0; step <= STEPS; step += 1) tracker.add(step * STEP_MS, FULL - step * STEP_PX);
    const stopped = STEPS * STEP_MS;
    assert.ok(tracker.velocityAt(stopped) < 0);
    assert.equal(tracker.velocityAt(stopped + HOLD_MS), 0);
    const height = FULL - STEPS * STEP_PX;
    assert.equal(
      releaseTarget({ height, velocity: tracker.velocityAt(stopped + HOLD_MS), half: HALF, full: FULL }),
      DETENT_HALF,
    );
  });

  test('a short pause slows the fling in proportion', () => {
    const tracker = createVelocityTracker();
    tracker.add(0, HALF);
    tracker.add(STEP_MS, HALF + STEP_PX);
    assert.equal(tracker.velocityAt(STEP_MS * QUARTER), STEP_PX / (STEP_MS * QUARTER));
  });
});
