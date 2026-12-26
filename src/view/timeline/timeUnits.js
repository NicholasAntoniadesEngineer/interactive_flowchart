import { dateFromDay, weekdayOf } from '../../domain/calendar.js';

const MILLISECONDS_PER_DAY = 86_400_000;
const DAYS_PER_WEEK = 7;
const MONDAY_INDEX = 1;
const JANUARY_INDEX = 0;
const FIRST_OF_MONTH = 1;

const dayFromUtc = (year, month) =>
  Math.round(Date.UTC(year, month, FIRST_OF_MONTH) / MILLISECONDS_PER_DAY);

const startOfMonth = (day) => {
  const date = dateFromDay(day);
  return dayFromUtc(date.getUTCFullYear(), date.getUTCMonth());
};

const startOfYear = (day) => dayFromUtc(dateFromDay(day).getUTCFullYear(), JANUARY_INDEX);

const startOfWeek = (day) =>
  day - ((weekdayOf(day) - MONDAY_INDEX + DAYS_PER_WEEK) % DAYS_PER_WEEK);

const nextMonth = (day) => {
  const date = dateFromDay(day);
  return dayFromUtc(date.getUTCFullYear(), date.getUTCMonth() + 1);
};

const nextYear = (day) => dayFromUtc(dateFromDay(day).getUTCFullYear() + 1, JANUARY_INDEX);

export const TIME_UNITS = Object.freeze({
  day: { floor: (day) => day, next: (day) => day + 1 },
  week: { floor: startOfWeek, next: (day) => day + DAYS_PER_WEEK },
  month: { floor: startOfMonth, next: nextMonth },
  year: { floor: startOfYear, next: nextYear },
});

export const segmentsOf = (unitName, rangeStart, rangeEnd) => {
  const unit = TIME_UNITS[unitName];
  const segments = [];
  for (let cursor = unit.floor(rangeStart); cursor < rangeEnd; cursor = unit.next(cursor)) {
    segments.push({
      unitStart: cursor,
      start: Math.max(cursor, rangeStart),
      end: Math.min(unit.next(cursor), rangeEnd),
    });
  }
  return segments;
};
