import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dateFromDay, dayFromIso, weekdayOf } from '../src/domain/calendar.js';
import { gridLines } from '../src/view/timeline/gridModel.js';
import { headerTiers } from '../src/view/timeline/headerModel.js';
import { createTimeScale } from '../src/view/timeline/timeScale.js';

const BASE_PIXELS = 15;
const MONDAY_INDEX = 1;
const PROJECT_START = dayFromIso('2026-11-16');
const PROJECT_END = dayFromIso('2027-02-01');
const DECEMBER_FIRST = dayFromIso('2026-12-01');
const SLIVER_PROJECT_END = dayFromIso('2027-01-08');
const NARROW_DAY_PIXELS = 12;
const TIGHT_DAY_PIXELS = 3;
const FIRST_TWO_DIGIT_DAY = 10;
const WIDE_WEEK_PIXELS_PER_DAY = 110;
const WIDE_MONTH_PIXELS_PER_DAY = 12;

const scaleFor = (zoomId) =>
  createTimeScale({ projectStart: PROJECT_START, projectEnd: PROJECT_END, zoomId });

describe('timeline scale', () => {
  test('labels week columns by their Monday', () => {
    const { minor } = headerTiers({ scale: scaleFor('week'), basePixels: BASE_PIXELS });
    for (const cell of minor) assert.equal(weekdayOf(cell.unitStart), MONDAY_INDEX);
  });

  test('centres day labels', () => {
    const { minor } = headerTiers({ scale: scaleFor('day'), basePixels: BASE_PIXELS });
    assert.ok(minor.every((cell) => cell.centered && cell.prefix !== ''));
  });

  test('labels months with their year above week columns', () => {
    const { major } = headerTiers({ scale: scaleFor('week'), basePixels: BASE_PIXELS });
    assert.ok(major.some((cell) => cell.unitStart === DECEMBER_FIRST && cell.label.includes('2026')));
  });

  test('draws one line per boundary, major winning over minor', () => {
    const scale = scaleFor('day');
    const lines = gridLines(scale).filter((line) => line.x === scale.x(DECEMBER_FIRST));
    assert.deepEqual(lines, [{ x: scale.x(DECEMBER_FIRST), major: true }]);
  });

  test('thins narrow day labels evenly instead of dropping two-digit days', () => {
    const scale = createTimeScale({
      projectStart: PROJECT_START,
      projectEnd: PROJECT_END,
      zoomId: 'day',
      pixelsPerDay: NARROW_DAY_PIXELS,
    });
    const shown = headerTiers({ scale, basePixels: BASE_PIXELS })
      .minor.filter((cell) => cell.visible)
      .map((cell) => dateFromDay(cell.unitStart).getUTCDate());
    assert.ok(shown.length > 0);
    assert.ok(shown.some((day) => day >= FIRST_TWO_DIGIT_DAY));
    assert.ok(shown.some((day) => day < FIRST_TWO_DIGIT_DAY));
  });

  test('shows only Mondays when days are very tight', () => {
    const scale = createTimeScale({
      projectStart: PROJECT_START,
      projectEnd: PROJECT_END,
      zoomId: 'day',
      pixelsPerDay: TIGHT_DAY_PIXELS,
    });
    const shown = headerTiers({ scale, basePixels: BASE_PIXELS }).minor.filter((cell) => cell.visible);
    assert.ok(shown.every((cell) => weekdayOf(cell.unitStart) === MONDAY_INDEX && cell.prefix === ''));
  });

  test('thins month labels by whole months, not by a sliver of a month at the edge', () => {
    const scale = createTimeScale({ projectStart: PROJECT_START, projectEnd: SLIVER_PROJECT_END, zoomId: 'month' });
    const { minor } = headerTiers({ scale, basePixels: BASE_PIXELS });
    const sliver = minor.at(-1);
    assert.equal(sliver.whole, false);
    assert.equal(sliver.visible, false);
    assert.ok(minor.slice(0, -1).every((cell) => cell.visible));
    assert.ok(minor.some((cell) => cell.unitStart === DECEMBER_FIRST && cell.visible));
  });

  test('labels days inside weeks once week columns are wide', () => {
    const scale = createTimeScale({
      projectStart: PROJECT_START,
      projectEnd: PROJECT_END,
      zoomId: 'week',
      pixelsPerDay: WIDE_WEEK_PIXELS_PER_DAY,
    });
    assert.equal(scale.level.minorUnit, 'day');
    assert.equal(scale.level.majorUnit, 'month');
  });

  test('labels weeks inside months once month columns are wide', () => {
    const scale = createTimeScale({
      projectStart: PROJECT_START,
      projectEnd: PROJECT_END,
      zoomId: 'month',
      pixelsPerDay: WIDE_MONTH_PIXELS_PER_DAY,
    });
    assert.equal(scale.level.minorUnit, 'week');
  });

  test('keeps the units of each zoom level at its default width', () => {
    for (const zoomId of ['day', 'week', 'month']) {
      const scale = scaleFor(zoomId);
      assert.equal(scale.level.minorUnit, zoomId);
    }
  });
});
