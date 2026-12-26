import { dateFromDay, weekdayOf } from '../../domain/calendar.js';
import {
  formatDayMonth,
  formatDayOfMonth,
  formatMonthName,
  formatMonthYear,
  formatWeekdayInitial,
  formatYear,
} from '../format.js';
import { half } from './barGeometry.js';
import { estimateTextWidth } from './textMetrics.js';
import { TIME_UNITS, segmentsOf } from './timeUnits.js';

const LABEL_INSET_RATIO = 0.4;
const WEEKDAY_SEPARATOR = ' ';

const MAJOR_LABELS = Object.freeze({ month: formatMonthYear, year: formatYear });

const MINOR_LABELS = Object.freeze({
  day: (unitStart) => ({ prefix: formatWeekdayInitial(unitStart), text: formatDayOfMonth(unitStart) }),
  week: (unitStart) => ({ prefix: '', text: formatDayMonth(unitStart) }),
  month: (unitStart) => ({ prefix: '', text: formatMonthName(unitStart) }),
});

const CENTERED_UNITS = new Set(['day']);

const MONDAY = 1;
const DAYS_PER_WEEK = 7;
const MONTH_END_DAY = 31;
const ALTERNATE = 2;
const FOUR_WEEKS = 4;
const QUARTER_MONTHS = 3;
const HALF_YEAR_MONTHS = 6;

const dayOfMonth = (day) => dateFromDay(day).getUTCDate();
const monthIndex = (day) => dateFromDay(day).getUTCMonth();
const weekIndex = (day) => Math.floor(day / DAYS_PER_WEEK);
const isMonday = (day) => weekdayOf(day) === MONDAY;

const everyCell = { span: 1, shows: () => true };
const everyNth = (span, indexOf) => ({ span, shows: (day) => indexOf(day) % span === 0 });

const LABEL_STRIDES = Object.freeze({
  day: [
    everyCell,
    { span: ALTERNATE, shows: (day) => dayOfMonth(day) % ALTERNATE === 1 && dayOfMonth(day) !== MONTH_END_DAY },
    { span: DAYS_PER_WEEK, shows: isMonday },
    { span: DAYS_PER_WEEK * ALTERNATE, shows: (day) => isMonday(day) && weekIndex(day) % ALTERNATE === 0 },
  ],
  week: [everyCell, everyNth(ALTERNATE, weekIndex), everyNth(FOUR_WEEKS, weekIndex)],
  month: [everyCell, everyNth(QUARTER_MONTHS, monthIndex), everyNth(HALF_YEAR_MONTHS, monthIndex)],
});

const isWholeUnit = (unitName, segment) =>
  segment.start === segment.unitStart && segment.end === TIME_UNITS[unitName].next(segment.unitStart);

const cellsOf = (unitName, scale) =>
  segmentsOf(unitName, scale.start, scale.end).map((segment) => ({
    unitStart: segment.unitStart,
    x: scale.x(segment.start),
    width: scale.x(segment.end) - scale.x(segment.start),
    whole: isWholeUnit(unitName, segment),
  }));

const strideCells = (cells) => {
  const whole = cells.filter((cell) => cell.whole);
  return whole.length > 0 ? whole : cells;
};

const fitsCell = (label, width, basePixels, inset) =>
  estimateTextWidth(label, basePixels) + inset <= width;

export const pinnedLabelX = ({ left, right, width, offset, inset }) =>
  Math.max(left + inset, Math.min(offset + inset, right - width - inset));

const fullLabel = ({ prefix, text }) => (prefix ? `${prefix}${WEEKDAY_SEPARATOR}${text}` : text);

const widestLabel = (labels, basePixels, pick) =>
  Math.max(0, ...labels.map((parts) => estimateTextWidth(pick(parts), basePixels)));

const minorLayout = (unitName, cells, labels, basePixels, inset) => {
  const narrowest = Math.min(...strideCells(cells).map((cell) => cell.width));
  const fits = (labelWidth, span) => labelWidth + inset <= narrowest * span;
  if (fits(widestLabel(labels, basePixels, fullLabel), 1)) return { withPrefix: true, stride: LABEL_STRIDES[unitName][0] };
  const textWidth = widestLabel(labels, basePixels, (parts) => parts.text);
  const stride = LABEL_STRIDES[unitName].find((candidate) => fits(textWidth, candidate.span)) ?? null;
  return { withPrefix: false, stride };
};

export const headerTiers = ({ scale, basePixels }) => {
  const inset = basePixels * LABEL_INSET_RATIO;
  const centered = CENTERED_UNITS.has(scale.level.minorUnit);
  const major = cellsOf(scale.level.majorUnit, scale).map((cell) => {
    const label = MAJOR_LABELS[scale.level.majorUnit](cell.unitStart);
    return {
      ...cell,
      label,
      labelX: cell.x + inset,
      inset,
      visible: fitsCell(label, cell.width, basePixels, inset),
    };
  });
  const unitName = scale.level.minorUnit;
  const cells = cellsOf(unitName, scale);
  const labels = cells.map((cell) => MINOR_LABELS[unitName](cell.unitStart));
  const minorInset = centered ? 0 : inset;
  const layout = minorLayout(unitName, cells, labels, basePixels, minorInset);
  const minor = cells.map((cell, index) => {
    const prefix = layout.withPrefix ? labels[index].prefix : '';
    const label = labels[index].text;
    const fits = cell.whole || fitsCell(fullLabel({ prefix, text: label }), cell.width, basePixels, minorInset);
    return {
      ...cell,
      prefix,
      label,
      centered,
      labelX: centered ? cell.x + half(cell.width) : cell.x + inset,
      visible: layout.stride !== null && layout.stride.shows(cell.unitStart) && fits,
    };
  });
  return { major, minor };
};
