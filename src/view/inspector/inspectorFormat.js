import { formatCount, formatDateRange, formatWeekdayDate } from '../format.js';

export const formatTaskCount = (count) => formatCount(count, 'task', 'tasks');

export const formatPercent = (value) => `${value}%`;

export const formatFactRange = (firstDay, lastDay) => ({
  wide: formatDateRange(firstDay, lastDay, formatWeekdayDate),
  narrow: formatDateRange(firstDay, lastDay),
});

export const formatDayUnit = (count) => (count === 1 ? 'day' : 'days');
