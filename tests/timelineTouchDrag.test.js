import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { moveMessage, resizeMessage } from '../src/view/timeline/dragFeedback.js';
import { EDGE_SCROLL_STEP_PX, EDGE_SCROLL_ZONE_PX, edgeScrollStep } from '../src/view/timeline/dragMath.js';

const START = 100;
const END = 500;
const MIDDLE = 300;
const TWO_TASKS = 2;
const TWO_DAYS = 2;
const FOUR_DAYS = 4;
const THREE_DAYS = 3;
const ONE_DAY = 1;

describe('drag feedback', () => {
  test('names one moved task with a signed calendar shift', () => {
    assert.equal(moveMessage({ count: 1, name: 'Buy domain name', dayDelta: TWO_DAYS }), 'Moved Buy domain name +2d');
    assert.equal(moveMessage({ count: 1, name: 'Buy domain name', dayDelta: -THREE_DAYS }), 'Moved Buy domain name −3d');
  });

  test('counts several moved tasks', () => {
    assert.equal(moveMessage({ count: TWO_TASKS, name: 'Ignored', dayDelta: FOUR_DAYS }), 'Moved 2 tasks +4d');
  });

  test('states a resized duration in workdays', () => {
    assert.equal(resizeMessage({ name: 'Build', duration: FOUR_DAYS }), 'Build now 4 days');
    assert.equal(resizeMessage({ name: 'Build', duration: ONE_DAY }), 'Build now 1 day');
  });
});

describe('edge auto-scroll', () => {
  const step = (x, travel) => edgeScrollStep({ x, travel, start: START, end: END });

  test('scrolls toward an edge the finger is dragging to', () => {
    assert.equal(step(END - 1, 1), EDGE_SCROLL_STEP_PX);
    assert.equal(step(START + 1, -1), -EDGE_SCROLL_STEP_PX);
  });

  test('rests away from the edges', () => {
    assert.equal(step(MIDDLE, 1), 0);
    assert.equal(step(END - EDGE_SCROLL_ZONE_PX, 1), 0);
    assert.equal(step(START + EDGE_SCROLL_ZONE_PX, -1), 0);
  });

  test('ignores an edge the finger is moving away from', () => {
    assert.equal(step(END - 1, -1), 0);
    assert.equal(step(START + 1, 1), 0);
  });
});
