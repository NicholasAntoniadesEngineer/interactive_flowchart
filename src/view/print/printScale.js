import { dateFromDay, dayFromIso, weekdayOf } from '../../domain/calendar.js';
import {
  formatMonthLong,
  formatMonthNarrow,
  formatMonthShort,
  formatTickDay,
  formatYearLabel,
} from './printFormat.js';

const DAYS_PER_WEEK = 7;
const MONDAY_INDEX = 1;
const TRAIL_WEEKS = 2;
const TRAIL_DAYS = 14;
const MONTHS_PER_YEAR = 12;
const ISO_PART_WIDTH = 2;
const ISO_YEAR_WIDTH = 4;

const isoDay = (year, monthIndex) => {
  const carry = Math.floor(monthIndex / MONTHS_PER_YEAR);
  const month = monthIndex - carry * MONTHS_PER_YEAR + 1;
  const yearText = String(year + carry).padStart(ISO_YEAR_WIDTH, '0');
  return dayFromIso(`${yearText}-${String(month).padStart(ISO_PART_WIDTH, '0')}-01`);
};

const monthStartOf = (day) => {
  const date = dateFromDay(day);
  return isoDay(date.getUTCFullYear(), date.getUTCMonth());
};

const nextMonthStart = (day) => {
  const date = dateFromDay(day);
  return isoDay(date.getUTCFullYear(), date.getUTCMonth() + 1);
};

const yearStartOf = (day) => isoDay(dateFromDay(day).getUTCFullYear(), 0);

const nextYearStart = (day) => isoDay(dateFromDay(day).getUTCFullYear() + 1, 0);

const mondayOnOrBefore = (day) =>
  day - ((weekdayOf(day) - MONDAY_INDEX + DAYS_PER_WEEK) % DAYS_PER_WEEK);

const segmentsOf = (start, end, firstOf, nextOf) => {
  const segments = [];
  for (let cursor = firstOf(start); cursor < end; cursor = nextOf(cursor)) {
    segments.push({ start: Math.max(cursor, start), end: Math.min(nextOf(cursor), end), first: cursor });
  }
  return segments;
};

const labelled = (segments, x, choose) =>
  segments.map((segment) => ({
    ...segment,
    label: choose(segment, x(segment.end) - x(segment.start)),
  }));

const weekScale = (start, end, width, metrics) => {
  const pixelsPerDay = width / (end - start);
  const x = (day) => (day - start) * pixelsPerDay;
  const majors = labelled(segmentsOf(start, end, monthStartOf, nextMonthStart), x, (segment, span) => {
    if (span >= metrics.monthLongMin) return formatMonthLong(segment.first);
    if (span >= metrics.monthNameMin) return formatMonthShort(segment.first);
    return '';
  });
  const minors = labelled(
    segmentsOf(start, end, (day) => day, (day) => day + DAYS_PER_WEEK),
    x,
    (segment) => formatTickDay(segment.start),
  );
  return { unit: 'week', start, end, pixelsPerDay, x, majors, minors };
};

const monthScale = (projectStart, projectEnd, width, metrics) => {
  const start = monthStartOf(projectStart);
  const end = nextMonthStart(projectEnd + TRAIL_DAYS);
  const pixelsPerDay = width / (end - start);
  const x = (day) => (day - start) * pixelsPerDay;
  const majors = labelled(segmentsOf(start, end, yearStartOf, nextYearStart), x, (segment, span) =>
    span >= metrics.monthNameMin ? formatYearLabel(segment.first) : '',
  );
  const minors = labelled(segmentsOf(start, end, monthStartOf, nextMonthStart), x, (segment, span) =>
    span >= metrics.monthNameMin ? formatMonthShort(segment.first) : formatMonthNarrow(segment.first),
  );
  return { unit: 'month', start, end, pixelsPerDay, x, majors, minors };
};

export const createPrintScale = ({ projectStart, projectEnd, width, metrics }) => {
  const weekStart = mondayOnOrBefore(projectStart);
  const weekEnd = mondayOnOrBefore(projectEnd) + TRAIL_WEEKS * DAYS_PER_WEEK;
  const weekWidth = (width / (weekEnd - weekStart)) * DAYS_PER_WEEK;
  return weekWidth >= metrics.weekMin
    ? weekScale(weekStart, weekEnd, width, metrics)
    : monthScale(projectStart, projectEnd, width, metrics);
};
