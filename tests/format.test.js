import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { calendarFor, dayFromIso } from '../src/domain/calendar.js';
import {
  MINUS_SIGN,
  RANGE_SEPARATOR,
  SUMMARY_SEPARATOR,
  finishDayOf,
  formatCount,
  formatSpanDates,
  joinSummary,
  formatDateRange,
  formatDayMonth,
  formatDayOfMonth,
  formatDayShift,
  formatMonthName,
  formatSavedTime,
  formatShortDays,
  formatWeekdayDate,
} from '../src/view/format.js';

const MONDAY = dayFromIso('2026-11-16');
const FRIDAY = dayFromIso('2026-11-20');
const SHIFT_FORWARD = 2;
const SHIFT_BACK = -3;
const LONG_TASK = 10;
const SAVED_YEAR = 2026;
const SAVED_MONTH_INDEX = 10;
const SAVED_DAY = 16;
const EARLIER_DAY = 12;
const SAVED_HOUR = 17;
const SAVED_MINUTE = 32;
const LATER_HOUR = 21;

const localMonth = new Intl.DateTimeFormat(undefined, { month: 'short' });

describe('weekday date', () => {
  test('names the weekday, day and month of a UTC day', () => {
    const text = formatWeekdayDate(MONDAY);
    assert.ok(text.includes(formatDayOfMonth(MONDAY)));
    assert.ok(text.includes(formatMonthName(MONDAY)));
    assert.notEqual(text, formatDayMonth(MONDAY));
  });

  test('changes from one day to the next', () => {
    assert.notEqual(formatWeekdayDate(MONDAY), formatWeekdayDate(MONDAY + 1));
  });
});

describe('date range', () => {
  test('shows a single day once', () => {
    assert.equal(formatDateRange(MONDAY, MONDAY), formatDayMonth(MONDAY));
  });

  test('joins the first and last day', () => {
    assert.equal(
      formatDateRange(MONDAY, FRIDAY),
      `${formatDayMonth(MONDAY)}${RANGE_SEPARATOR}${formatDayMonth(FRIDAY)}`,
    );
  });

  test('formats both ends with the given day format', () => {
    assert.equal(
      formatDateRange(MONDAY, FRIDAY, formatWeekdayDate),
      `${formatWeekdayDate(MONDAY)}${RANGE_SEPARATOR}${formatWeekdayDate(FRIDAY)}`,
    );
  });
});

describe('short day counts', () => {
  test('abbreviates a count of days', () => {
    assert.equal(formatShortDays(1), '1d');
    assert.equal(formatShortDays(LONG_TASK), `${LONG_TASK}d`);
  });

  test('signs a shift in days', () => {
    assert.equal(formatDayShift(SHIFT_FORWARD), `+${SHIFT_FORWARD}d`);
    assert.equal(formatDayShift(SHIFT_BACK), `${MINUS_SIGN}${-SHIFT_BACK}d`);
    assert.equal(formatDayShift(0), '0d');
  });
});

describe('saved time', () => {
  const saved = new Date(SAVED_YEAR, SAVED_MONTH_INDEX, SAVED_DAY, SAVED_HOUR, SAVED_MINUTE);

  test('shows only the time for a save made today', () => {
    const now = new Date(SAVED_YEAR, SAVED_MONTH_INDEX, SAVED_DAY, LATER_HOUR);
    const text = formatSavedTime(saved.toISOString(), now);
    assert.ok(text.includes(String(SAVED_MINUTE)));
    assert.ok(!text.includes(localMonth.format(saved)));
  });

  test('adds the date for a save made on another day', () => {
    const earlier = new Date(SAVED_YEAR, SAVED_MONTH_INDEX, EARLIER_DAY, SAVED_HOUR, SAVED_MINUTE);
    const now = new Date(SAVED_YEAR, SAVED_MONTH_INDEX, SAVED_DAY, LATER_HOUR);
    const text = formatSavedTime(earlier.toISOString(), now);
    assert.ok(text.includes(String(SAVED_MINUTE)));
    assert.ok(text.includes(localMonth.format(earlier)));
  });
});

describe('finish day of a span', () => {
  const weekdays = calendarFor(true);
  const SATURDAY = dayFromIso('2026-11-21');

  test('is the last working day before the exclusive end', () => {
    assert.equal(finishDayOf(weekdays, { start: MONDAY, end: SATURDAY }), FRIDAY);
  });

  test('is the start for a point in time', () => {
    assert.equal(finishDayOf(weekdays, { start: FRIDAY, end: FRIDAY }), FRIDAY);
  });

  test('formats a span as an inclusive range', () => {
    assert.equal(formatSpanDates(weekdays, { start: MONDAY, end: SATURDAY }), formatDateRange(MONDAY, FRIDAY));
    assert.equal(formatSpanDates(weekdays, { start: FRIDAY, end: FRIDAY }), formatDayMonth(FRIDAY));
  });
});

describe('summary parts', () => {
  test('joins the filled parts with the separator', () => {
    assert.equal(joinSummary('9 Dec', '', null, 'Lara'), `9 Dec${SUMMARY_SEPARATOR}Lara`);
    assert.equal(joinSummary(), '');
  });

  test('counts in the singular and the plural', () => {
    assert.equal(formatCount(1, 'subtask', 'subtasks'), '1 subtask');
    assert.equal(formatCount(0, 'subtask', 'subtasks'), '0 subtasks');
    assert.equal(formatCount(LONG_TASK, 'subtask', 'subtasks'), '10 subtasks');
  });
});
