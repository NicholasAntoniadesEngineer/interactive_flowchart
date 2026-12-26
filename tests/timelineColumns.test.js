import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { PIXELS_PER_DAY_MAX, PIXELS_PER_DAY_MIN } from '../src/app/columnSizes.js';
import { dayFromIso } from '../src/domain/calendar.js';
import {
  anchoredScrollLeft,
  boundaryHandleWidth,
  columnBoundaries,
  resizedPixelsPerDay,
  storedPixelsPerDay,
} from '../src/view/timeline/columnResize.js';
import { createTimeScale, rescaleTime } from '../src/view/timeline/timeScale.js';

const BASE_PIXELS = 15;
const HALVES = 2;
const DAYS_PER_WEEK = 7;
const WEEK_PIXELS = 14;
const GROWTH = 35;
const HUGE = 100_000;
const SCROLL_LEFT = 500;
const POINTER_SHIFT = 21;
const PROJECT_START = dayFromIso('2026-11-16');
const PROJECT_END = dayFromIso('2027-02-01');

const weekScale = createTimeScale({ projectStart: PROJECT_START, projectEnd: PROJECT_END, zoomId: 'week' });

describe('column resize', () => {
  test('puts one boundary between each pair of minor cells', () => {
    const boundaries = columnBoundaries(weekScale);
    assert.ok(boundaries.length > 0);
    assert.ok(boundaries.every((boundary) => boundary.day > boundary.cellStart));
    assert.ok(boundaries.slice(1).every((boundary) => boundary.day - boundary.cellStart === DAYS_PER_WEEK));
    assert.ok(boundaries.every((boundary) => boundary.x === weekScale.x(boundary.day)));
  });

  test('grows the unit by the pointer distance', () => {
    const next = resizedPixelsPerDay({ pixelsPerDay: WEEK_PIXELS, cellDays: DAYS_PER_WEEK, deltaX: GROWTH });
    assert.equal(next * DAYS_PER_WEEK, WEEK_PIXELS * DAYS_PER_WEEK + GROWTH);
  });

  test('clamps the width to the column limits', () => {
    const resize = (deltaX) => resizedPixelsPerDay({ pixelsPerDay: WEEK_PIXELS, cellDays: DAYS_PER_WEEK, deltaX });
    assert.equal(resize(-HUGE), PIXELS_PER_DAY_MIN);
    assert.equal(resize(HUGE), PIXELS_PER_DAY_MAX);
  });

  test('keeps the dragged boundary under the pointer', () => {
    const [, boundary] = columnBoundaries(weekScale);
    const cellDays = boundary.day - boundary.cellStart;
    const next = resizedPixelsPerDay({ pixelsPerDay: WEEK_PIXELS, cellDays, deltaX: POINTER_SHIFT });
    const scrollLeft = anchoredScrollLeft({
      scrollLeft: SCROLL_LEFT,
      anchorDay: boundary.cellStart,
      scaleStart: weekScale.start,
      from: WEEK_PIXELS,
      to: next,
    });
    const resized = rescaleTime(weekScale, next);
    const before = weekScale.x(boundary.day) - SCROLL_LEFT;
    const after = resized.x(boundary.day) - scrollLeft;
    assert.ok(Math.abs(after - before - POINTER_SHIFT) < 1);
  });

  test('never scrolls before the start', () => {
    assert.equal(
      anchoredScrollLeft({ scrollLeft: 0, anchorDay: weekScale.end, scaleStart: weekScale.start, from: WEEK_PIXELS, to: 1 }),
      0,
    );
  });

  test('stores the default width as no override', () => {
    assert.equal(storedPixelsPerDay(WEEK_PIXELS, 'week'), null);
    assert.equal(storedPixelsPerDay(WEEK_PIXELS + 1, 'week'), WEEK_PIXELS + 1);
  });

  test('rescales without moving the scale start', () => {
    const resized = rescaleTime(weekScale, WEEK_PIXELS + 1);
    assert.equal(resized.start, weekScale.start);
    assert.equal(resized.end, weekScale.end);
    assert.equal(resized.level.customWidth, true);
  });

  test('keeps handles narrower than half a cell', () => {
    const boundaries = columnBoundaries(weekScale);
    const width = boundaryHandleWidth({ basePixels: BASE_PIXELS, scale: weekScale, boundaries });
    assert.ok(width > 0);
    assert.ok(width <= (DAYS_PER_WEEK * WEEK_PIXELS) / HALVES);
  });
});
