import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { PIXELS_PER_DAY_MAX, PIXELS_PER_DAY_MIN } from '../src/app/columnSizes.js';
import { dayFromIso } from '../src/domain/calendar.js';
import { clampPixelsPerDay, storedPixelsPerDay } from '../src/view/timeline/columnResize.js';
import { TODAY_LEAD_SHARE, dayAtShare, leadScrollLeft, openingDay } from '../src/view/timeline/scrollAnchor.js';
import { createTimeScale, rescaleTime, zoomLevel } from '../src/view/timeline/timeScale.js';
import { zoomMenuGroups } from '../src/view/timeline/zoomChip.js';
import { FIT_LEAD_SHARE, FIT_SPAN_SHARE, fitScrollLeft, fitZoom, nearestZoomId, pinchZoom } from '../src/view/timeline/zoomMath.js';

const PROJECT_START = dayFromIso('2026-11-16');
const PROJECT_END = dayFromIso('2027-01-11');
const WEEK_PIXELS = 14;
const DAY_PIXELS = 36;
const MONTH_PIXELS = 4;
const BETWEEN_WEEK_AND_DAY = 22;
const BETWEEN_MONTH_AND_WEEK = 8;
const ZOOM_IN = 2.6;
const HUGE_FACTOR = 1000;
const TINY_FACTOR = 0.001;
const PHONE_WIDTH = 377;
const ROUND_GUTTER = 8;
const WIDE_WIDTH = 5000;
const VISIBLE_WIDTH = 400;
const TODAY_X = 500;
const SCROLL_LEFT = 140;
const UNEVEN_PIXELS = 14.333;
const TWO_PLACES = 100;
const QUARTER = 0.25;
const TOLERANCE = 1e-9;

const weekScale = createTimeScale({ projectStart: PROJECT_START, projectEnd: PROJECT_END, zoomId: 'week' });

describe('zoom levels', () => {
  test('pick the level whose default width is nearest on a log scale', () => {
    assert.equal(nearestZoomId(WEEK_PIXELS), 'week');
    assert.equal(nearestZoomId(DAY_PIXELS), 'day');
    assert.equal(nearestZoomId(MONTH_PIXELS), 'month');
    assert.equal(nearestZoomId(BETWEEN_WEEK_AND_DAY), 'week');
    assert.equal(nearestZoomId(BETWEEN_MONTH_AND_WEEK), 'week');
    assert.equal(nearestZoomId(PIXELS_PER_DAY_MAX), 'day');
    assert.equal(nearestZoomId(PIXELS_PER_DAY_MIN), 'month');
  });

  test('pinch scales the starting width and moves to the nearest level', () => {
    const zoom = pinchZoom({ pixelsPerDay: WEEK_PIXELS, factor: ZOOM_IN });
    assert.equal(zoom.pixelsPerDay, clampPixelsPerDay(WEEK_PIXELS * ZOOM_IN));
    assert.equal(zoom.zoomId, 'day');
    assert.equal(zoom.stored, zoom.pixelsPerDay);
  });

  test('pinch stays within the column limits', () => {
    assert.equal(pinchZoom({ pixelsPerDay: WEEK_PIXELS, factor: HUGE_FACTOR }).pixelsPerDay, PIXELS_PER_DAY_MAX);
    assert.equal(pinchZoom({ pixelsPerDay: WEEK_PIXELS, factor: TINY_FACTOR }).pixelsPerDay, PIXELS_PER_DAY_MIN);
  });

  test('a pinch that ends on a default width stores no override', () => {
    assert.equal(pinchZoom({ pixelsPerDay: WEEK_PIXELS, factor: 1 }).stored, null);
  });

  test('fit spreads the project over its share of the width', () => {
    const zoom = fitZoom({ projectStart: PROJECT_START, projectEnd: PROJECT_END, width: PHONE_WIDTH });
    const expected = clampPixelsPerDay((PHONE_WIDTH * FIT_SPAN_SHARE) / (PROJECT_END - PROJECT_START));
    assert.equal(zoom.pixelsPerDay, expected);
    assert.equal(zoom.zoomId, nearestZoomId(expected));
  });

  test('fit leaves a share of the width before the project start', () => {
    const startX = WIDE_WIDTH;
    const gutter = ROUND_GUTTER;
    assert.equal(fitScrollLeft({ startX, width: PHONE_WIDTH, gutter }), startX - gutter - PHONE_WIDTH * FIT_LEAD_SHARE);
    assert.ok(FIT_LEAD_SHARE + FIT_SPAN_SHARE < 1);
  });

  test('fit clamps a wide board and an empty project', () => {
    assert.equal(fitZoom({ projectStart: PROJECT_START, projectEnd: PROJECT_END, width: WIDE_WIDTH }).zoomId, 'day');
    const empty = fitZoom({ projectStart: PROJECT_START, projectEnd: PROJECT_START, width: PHONE_WIDTH });
    assert.equal(empty.pixelsPerDay, PIXELS_PER_DAY_MAX);
  });

  test('widths round to two places', () => {
    assert.equal(clampPixelsPerDay(UNEVEN_PIXELS), Math.round(UNEVEN_PIXELS * TWO_PLACES) / TWO_PLACES);
  });

  test('a default width is stored as no override for that level', () => {
    assert.equal(storedPixelsPerDay(zoomLevel('day').pixelsPerDay, 'day'), null);
    assert.equal(storedPixelsPerDay(zoomLevel('day').pixelsPerDay, 'week'), zoomLevel('day').pixelsPerDay);
  });

  test('a preview can switch the level and keep the scale start', () => {
    const preview = rescaleTime(weekScale, DAY_PIXELS, 'day');
    assert.equal(preview.level.id, 'day');
    assert.equal(preview.level.minorUnit, 'day');
    assert.equal(preview.start, weekScale.start);
  });
});

describe('zoom chip menu', () => {
  const groups = zoomMenuGroups({ zoomId: 'week', zoomTo: () => {}, fit: () => {} });

  test('lists the levels with the current one checked, then Fit', () => {
    assert.deepEqual(
      groups[0].map((item) => [item.label, item.checked]),
      [
        ['Days', false],
        ['Weeks', true],
        ['Months', false],
      ],
    );
    assert.deepEqual(
      groups[1].map((item) => [item.id, item.icon]),
      [['fit', 'fit']],
    );
  });

  test('gives every item a tip', () => {
    assert.ok(groups.flat().every((item) => item.tip.length > 0));
  });

  test('runs the chosen level', () => {
    const chosen = [];
    const menu = zoomMenuGroups({ zoomId: 'week', zoomTo: (zoomId) => chosen.push(zoomId), fit: () => chosen.push('fit') });
    for (const item of menu.flat()) item.run();
    assert.deepEqual(chosen, ['day', 'week', 'month', 'fit']);
  });
});

describe('timeline opening position', () => {
  const schedule = { projectStart: PROJECT_START, projectEnd: PROJECT_END };

  test('opens on today while today is inside the project', () => {
    assert.equal(openingDay({ today: PROJECT_START + 1, schedule }), PROJECT_START + 1);
    assert.equal(openingDay({ today: PROJECT_START, schedule }), PROJECT_START);
  });

  test('opens on the project start otherwise', () => {
    assert.equal(openingDay({ today: PROJECT_START - 1, schedule }), PROJECT_START);
    assert.equal(openingDay({ today: PROJECT_END, schedule }), PROJECT_START);
  });

  test('puts the day a quarter of the way in', () => {
    assert.equal(TODAY_LEAD_SHARE, QUARTER);
    assert.equal(leadScrollLeft({ x: TODAY_X, visibleWidth: VISIBLE_WIDTH }), TODAY_X - VISIBLE_WIDTH * QUARTER);
  });

  test('never scrolls before the start', () => {
    assert.equal(leadScrollLeft({ x: 0, visibleWidth: VISIBLE_WIDTH }), 0);
  });

  test('reads the day back from the same share', () => {
    const day = dayAtShare({ scale: weekScale, scrollLeft: SCROLL_LEFT, visibleWidth: VISIBLE_WIDTH, share: TODAY_LEAD_SHARE });
    const left = leadScrollLeft({ x: weekScale.x(day), visibleWidth: VISIBLE_WIDTH });
    assert.ok(Math.abs(left - SCROLL_LEFT) < TOLERANCE);
  });
});
