import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dayFromIso } from '../src/domain/calendar.js';
import {
  formatCount,
  formatDateRange,
  formatWeekdayDate,
  joinSummary,
  SUMMARY_SEPARATOR,
} from '../src/view/format.js';
import {
  formatDayUnit,
  formatFactRange,
  formatPercent,
  formatTaskCount,
} from '../src/view/inspector/inspectorFormat.js';

const MANY = 3;
const HALF = 50;

describe('inspector format', () => {
  test('pluralises counts', () => {
    assert.equal(formatCount(1, 'pin', 'pins'), '1 pin');
    assert.equal(formatCount(MANY, 'pin', 'pins'), `${MANY} pins`);
    assert.equal(formatTaskCount(0), '0 tasks');
  });

  test('joins only present summary parts', () => {
    assert.equal(joinSummary('a', null, 'b', ''), `a${SUMMARY_SEPARATOR}b`);
  });

  test('formats a percentage', () => {
    assert.equal(formatPercent(HALF), '50%');
  });

  test('gives the peek facts a weekday range and a short range', () => {
    const start = dayFromIso('2026-11-18');
    const finish = dayFromIso('2026-11-19');
    assert.deepEqual(formatFactRange(start, finish), {
      wide: formatDateRange(start, finish, formatWeekdayDate),
      narrow: formatDateRange(start, finish),
    });
    assert.deepEqual(formatFactRange(start, start), {
      wide: formatWeekdayDate(start),
      narrow: formatDateRange(start, start),
    });
  });

  test('names the stepper unit by count', () => {
    assert.equal(formatDayUnit(1), 'day');
    assert.equal(formatDayUnit(0), 'days');
    assert.equal(formatDayUnit(MANY), 'days');
  });
});
