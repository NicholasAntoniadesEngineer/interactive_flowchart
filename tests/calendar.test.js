import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  dayFromIso,
  everyDayCalendar,
  isIsoDate,
  isoFromDay,
  weekdayCalendar,
} from '../src/domain/calendar.js';
import { ONE_WEEK, THREE_DAYS } from './fixtures.js';

const day = dayFromIso;
const CALENDAR_WEEK = 7;

describe('calendar', () => {
  test('round-trips ISO dates', () => {
    assert.equal(isoFromDay(day('2026-11-16')), '2026-11-16');
  });

  test('rejects impossible dates', () => {
    assert.equal(isIsoDate('2026-02-30'), false);
    assert.equal(isIsoDate('16/11/2026'), false);
    assert.throws(() => dayFromIso('2026-13-01'), RangeError);
  });

  test('weekday calendar skips the weekend when advancing', () => {
    const friday = day('2026-11-20');
    assert.equal(isoFromDay(weekdayCalendar.advance(friday, THREE_DAYS)), '2026-11-25');
  });

  test('a full working week ends on the following Monday, exclusive', () => {
    assert.equal(isoFromDay(weekdayCalendar.advance(day('2026-11-16'), ONE_WEEK)), '2026-11-21');
    assert.equal(
      isoFromDay(weekdayCalendar.snapForward(weekdayCalendar.advance(day('2026-11-16'), ONE_WEEK))),
      '2026-11-23',
    );
  });

  test('snaps weekend starts forward to Monday', () => {
    assert.equal(isoFromDay(weekdayCalendar.snapForward(day('2026-11-21'))), '2026-11-23');
  });

  test('retreat inverts advance', () => {
    const start = day('2026-11-18');
    const end = weekdayCalendar.advance(start, ONE_WEEK);
    assert.equal(weekdayCalendar.retreat(end, ONE_WEEK), start);
  });

  test('counts workdays between two days', () => {
    assert.equal(weekdayCalendar.workdaysBetween(day('2026-11-16'), day('2026-11-23')), ONE_WEEK);
    assert.equal(everyDayCalendar.workdaysBetween(day('2026-11-23'), day('2026-11-16')), -CALENDAR_WEEK);
  });
});
