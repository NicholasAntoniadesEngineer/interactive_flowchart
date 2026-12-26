import { dateFromDay } from '../../domain/calendar.js';

const formatter = (options) => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options });

const DAY_MONTH_YEAR = formatter({ day: 'numeric', month: 'short', year: 'numeric' });
const SHORT_DATE = formatter({ day: 'numeric', month: 'short', year: '2-digit' });
const DAY_MONTH = formatter({ day: 'numeric', month: 'short' });
const DAY_ONLY = formatter({ day: 'numeric' });
const MONTH_LONG = formatter({ month: 'long', year: 'numeric' });
const MONTH_SHORT = formatter({ month: 'short' });
const MONTH_NARROW = formatter({ month: 'narrow' });
const YEAR_ONLY = formatter({ year: 'numeric' });

const formatWith = (format) => (day) => format.format(dateFromDay(day));

export const formatPrintDate = formatWith(DAY_MONTH_YEAR);
export const formatTableDate = formatWith(SHORT_DATE);
export const formatMarkDate = formatWith(DAY_MONTH);
export const formatTickDay = formatWith(DAY_ONLY);
export const formatMonthLong = formatWith(MONTH_LONG);
export const formatMonthShort = formatWith(MONTH_SHORT);
export const formatMonthNarrow = formatWith(MONTH_NARROW);
export const formatYearLabel = formatWith(YEAR_ONLY);

export const formatPageNumber = (page, total) => `Page ${page} of ${total}`;
