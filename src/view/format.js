import { dateFromDay } from '../domain/calendar.js';

const dateFormatter = (options) =>
  new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options });

const DAY_OF_MONTH = dateFormatter({ day: 'numeric' });
const WEEKDAY_INITIAL = dateFormatter({ weekday: 'narrow' });
const DAY_MONTH = dateFormatter({ day: 'numeric', month: 'short' });
const MONTH_NAME = dateFormatter({ month: 'short' });
const MONTH_YEAR = dateFormatter({ month: 'long', year: 'numeric' });
const YEAR_ONLY = dateFormatter({ year: 'numeric' });
const WEEKDAY_DATE = dateFormatter({ weekday: 'short', day: 'numeric', month: 'short' });
const FULL_DATE = dateFormatter({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const TIME_STAMP = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const CLOCK_TIME = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
const DATED_CLOCK_TIME = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export const RANGE_SEPARATOR = ' – ';
export const SUMMARY_SEPARATOR = ' · ';
export const MINUS_SIGN = '−';
const SHORT_DAYS_UNIT = 'd';
const PLUS_SIGN = '+';

const formatWith = (formatter) => (day) => formatter.format(dateFromDay(day));

export const formatDayOfMonth = formatWith(DAY_OF_MONTH);
export const formatWeekdayInitial = formatWith(WEEKDAY_INITIAL);
export const formatDayMonth = formatWith(DAY_MONTH);
export const formatWeekdayDate = formatWith(WEEKDAY_DATE);
export const formatMonthName = formatWith(MONTH_NAME);
export const formatMonthYear = formatWith(MONTH_YEAR);
export const formatYear = formatWith(YEAR_ONLY);
export const formatFullDate = formatWith(FULL_DATE);
export const formatTimestamp = (iso) => TIME_STAMP.format(new Date(iso));

export const formatDateRange = (firstDay, lastDay, formatDay = formatDayMonth) =>
  firstDay === lastDay
    ? formatDay(firstDay)
    : `${formatDay(firstDay)}${RANGE_SEPARATOR}${formatDay(lastDay)}`;

export const finishDayOf = (calendar, span) =>
  span.end > span.start ? calendar.lastWorkdayBefore(span.end) : span.start;

export const formatSpanDates = (calendar, span, formatDay = formatDayMonth) =>
  formatDateRange(span.start, finishDayOf(calendar, span), formatDay);

export const joinSummary = (...parts) => parts.filter(Boolean).join(SUMMARY_SEPARATOR);

export const formatCount = (count, singular, plural) =>
  count === 1 ? `1 ${singular}` : `${count} ${plural}`;

const isSameLocalDate = (left, right) => left.toDateString() === right.toDateString();

export const formatSavedTime = (iso, now = new Date()) => {
  const saved = new Date(iso);
  return (isSameLocalDate(saved, now) ? CLOCK_TIME : DATED_CLOCK_TIME).format(saved);
};

export const formatWorkdays = (count) => (count === 1 ? '1 day' : `${count} days`);

export const formatShortDays = (count) => `${count}${SHORT_DAYS_UNIT}`;

export const formatDayShift = (delta) => {
  if (delta > 0) return `${PLUS_SIGN}${formatShortDays(delta)}`;
  if (delta < 0) return `${MINUS_SIGN}${formatShortDays(-delta)}`;
  return formatShortDays(delta);
};

export const STATUS_LABELS = Object.freeze({
  'not-started': 'Not started',
  'in-progress': 'In progress',
  blocked: 'Blocked',
  done: 'Done',
});

export const DOCUMENT_STATUS_LABELS = Object.freeze({
  repository: 'Matches repository',
  draft: 'Draft',
  conflict: 'Repository changed',
  local: 'Local chart',
  saving: 'Saving',
  saved: 'Saved',
});
