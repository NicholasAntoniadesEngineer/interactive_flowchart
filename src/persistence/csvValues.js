import { dayFromIso, isIsoDate, isoFromDay } from '../domain/calendar.js';

export const DATE_ORDERS = Object.freeze({ dayFirst: 'day-first', monthFirst: 'month-first' });

const MONTHS = Object.freeze([
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
]);
const MONTH_PREFIX_LENGTH = 3;
const MONTHS_IN_YEAR = 12;
const FIRST_MONTH = 1;
const CENTURY_BASE = 2000;
const TWO_DIGIT_YEAR = 2;
const DAY_PAD = 2;
const YEAR_PAD = 4;
const PROBE_MONTH_INDEX = 0;
const PROBE_DAY = 13;
const SERIAL_EPOCH_ISO = '1899-12-30';
const SERIAL_PATTERN = /^\d{5}$/;
const ISO_LIKE = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/;
const NUMERIC_DATE = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/;
const DAY_MONTH_NAME = /^(\d{1,2})[\s.-]*([a-z]+)\.?[\s,.-]*(\d{2}|\d{4})$/i;
const MONTH_NAME_DAY = /^([a-z]+)\.?[\s.-]*(\d{1,2})(?:st|nd|rd|th)?,?[\s.-]*(\d{2}|\d{4})$/i;
const SPACES = /[\s\u00a0\u202f]+/g;
const FORMULA_START = /^'*[=+\-@\t\r\n\uff1d\uff0b\uff0d\uff20]/;
const ESCAPE_PREFIX = "'";
const TAB_PREFIX = '\t';
export const SPREADSHEET_ERRORS = Object.freeze(['#NAME?', '#VALUE!', '#REF!', '#DIV/0!', '#N/A', '#ERROR!', '#NUM!', '#NULL!']);
const YES_WORDS = Object.freeze(['yes', 'y', 'true', '1']);
const NO_WORDS = Object.freeze(['no', 'n', 'false', '0', '']);

export const cleanCell = (value) => value.replace(SPACES, ' ').trim();

const fullYear = (text) => (text.length === TWO_DIGIT_YEAR ? CENTURY_BASE + Number(text) : Number(text));

const isoOf = (year, month, day) => {
  const iso = `${String(year).padStart(YEAR_PAD, '0')}-${String(month).padStart(DAY_PAD, '0')}-${String(day).padStart(DAY_PAD, '0')}`;
  return isIsoDate(iso) ? iso : null;
};

const monthNumber = (name) => {
  const index = MONTHS.indexOf(name.slice(0, MONTH_PREFIX_LENGTH).toLowerCase());
  return index === -1 ? null : index + FIRST_MONTH;
};

export const numericDateParts = (value) => {
  const match = NUMERIC_DATE.exec(cleanCell(value));
  return match ? { first: Number(match[1]), second: Number(match[2]), year: fullYear(match[3]) } : null;
};

export const orderEvidence = (value) => {
  const parts = numericDateParts(value);
  if (!parts) return null;
  if (parts.first > MONTHS_IN_YEAR && parts.second <= MONTHS_IN_YEAR) return DATE_ORDERS.dayFirst;
  if (parts.second > MONTHS_IN_YEAR && parts.first <= MONTHS_IN_YEAR) return DATE_ORDERS.monthFirst;
  return null;
};

export const isAmbiguousDate = (value) => numericDateParts(value) !== null && orderEvidence(value) === null;

export const parseSpreadsheetDate = (value, order) => {
  const text = cleanCell(value);
  if (text === '') return null;
  const iso = ISO_LIKE.exec(text);
  if (iso) return isoOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  if (SERIAL_PATTERN.test(text)) return isoFromDay(dayFromIso(SERIAL_EPOCH_ISO) + Number(text));
  const parts = numericDateParts(text);
  if (parts) {
    const dayFirst = order === DATE_ORDERS.dayFirst;
    return isoOf(parts.year, dayFirst ? parts.second : parts.first, dayFirst ? parts.first : parts.second);
  }
  const dayMonth = DAY_MONTH_NAME.exec(text);
  if (dayMonth) {
    const month = monthNumber(dayMonth[2]);
    return month ? isoOf(fullYear(dayMonth[3]), month, Number(dayMonth[1])) : null;
  }
  const monthDay = MONTH_NAME_DAY.exec(text);
  if (monthDay) {
    const month = monthNumber(monthDay[1]);
    return month ? isoOf(fullYear(monthDay[3]), month, Number(monthDay[2])) : null;
  }
  return null;
};

export const localeDateOrder = (locale) => {
  const parts = new Intl.DateTimeFormat(locale).formatToParts(new Date(Date.UTC(CENTURY_BASE, PROBE_MONTH_INDEX, PROBE_DAY)));
  const types = parts.map((part) => part.type).filter((type) => type === 'day' || type === 'month');
  return types[0] === 'day' ? DATE_ORDERS.dayFirst : DATE_ORDERS.monthFirst;
};

export const escapeText = (value) => (FORMULA_START.test(value) ? `${ESCAPE_PREFIX}${value}` : value);

export const unescapeText = (value) => {
  for (const prefix of [ESCAPE_PREFIX, TAB_PREFIX]) {
    if (value.startsWith(prefix) && FORMULA_START.test(value.slice(prefix.length))) return value.slice(prefix.length);
  }
  return value;
};

export const isSpreadsheetError = (value) => SPREADSHEET_ERRORS.includes(cleanCell(value).toUpperCase());

export const parseYesNo = (value) => {
  const word = cleanCell(value).toLowerCase();
  if (YES_WORDS.includes(word)) return true;
  if (NO_WORDS.includes(word)) return false;
  return null;
};
