import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { barInView, rowScrollTop, scrollWithin } from '../src/view/shell/selectionReveal.js';

const TOUCH = 44;
const ROW = 48;
const SCROLL_TOP = 200;
const VISIBLE_TOP = 296;
const SCREEN_RIGHT = 393;
const SLIVER_START = 392;
const SLIVER_END = 420;
const WIDE_END = 520;
const HALF_SHOWN_START = 340;
const MILESTONE_DAY = 300;
const PAST_EDGE = 400;
const TIGHT_BOTTOM = 320;
const ROOMY_BOTTOM = 600;
const BELOW_TOP = 700;
const ABOVE_TOP = 250;
const CONTENT = 1274;
const VIEWPORT = 393;

describe('selection reveal', () => {
  const view = { visibleLeft: 0, visibleRight: SCREEN_RIGHT, minVisible: TOUCH };

  test('a bar that shows only a sliver at the edge is not in view', () => {
    assert.equal(barInView({ ...view, start: SLIVER_START, end: SLIVER_END }), false);
    assert.equal(barInView({ ...view, start: SLIVER_START, end: WIDE_END }), false);
  });

  test('a bar is in view once a touch target of it, or all of a short one, shows', () => {
    assert.equal(barInView({ ...view, start: HALF_SHOWN_START, end: WIDE_END }), true);
    assert.equal(barInView({ ...view, start: MILESTONE_DAY, end: MILESTONE_DAY }), true);
    assert.equal(barInView({ ...view, start: PAST_EDGE, end: PAST_EDGE }), false);
  });

  test('keeps a row that already shows, and scrolls a hidden one to the nearest edge', () => {
    const frame = { visibleTop: VISIBLE_TOP, visibleBottom: ROOMY_BOTTOM, scrollTop: SCROLL_TOP };
    assert.equal(rowScrollTop({ ...frame, top: VISIBLE_TOP, bottom: VISIBLE_TOP + ROW }), SCROLL_TOP);
    assert.equal(
      rowScrollTop({ ...frame, top: BELOW_TOP, bottom: BELOW_TOP + ROW }),
      SCROLL_TOP + BELOW_TOP + ROW - ROOMY_BOTTOM,
    );
    assert.equal(rowScrollTop({ ...frame, top: ABOVE_TOP, bottom: ABOVE_TOP + ROW }), SCROLL_TOP + ABOVE_TOP - VISIBLE_TOP);
  });

  test('shows the top of a row when less than a row of board is left above the sheet', () => {
    const frame = { visibleTop: VISIBLE_TOP, visibleBottom: TIGHT_BOTTOM, scrollTop: SCROLL_TOP };
    assert.equal(rowScrollTop({ ...frame, top: BELOW_TOP, bottom: BELOW_TOP + ROW }), SCROLL_TOP + BELOW_TOP - VISIBLE_TOP);
  });

  test('leaves the board alone when the sheet covers all of it', () => {
    const frame = { visibleTop: VISIBLE_TOP, visibleBottom: VISIBLE_TOP, scrollTop: SCROLL_TOP };
    assert.equal(rowScrollTop({ ...frame, top: BELOW_TOP, bottom: BELOW_TOP + ROW }), SCROLL_TOP);
  });

  test('keeps a scroll target inside the scroll range', () => {
    assert.equal(scrollWithin(-ROW, CONTENT, VIEWPORT), 0);
    assert.equal(scrollWithin(SCROLL_TOP, CONTENT, VIEWPORT), SCROLL_TOP);
    assert.equal(scrollWithin(CONTENT, CONTENT, VIEWPORT), CONTENT - VIEWPORT);
    assert.equal(scrollWithin(SCROLL_TOP, VIEWPORT, CONTENT), 0);
  });
});
