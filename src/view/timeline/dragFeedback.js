import { formatDayShift, formatWorkdays } from '../format.js';

export const moveMessage = ({ count, name, dayDelta }) =>
  `Moved ${count === 1 ? name : `${count} tasks`} ${formatDayShift(dayDelta)}`;

export const resizeMessage = ({ name, duration }) => `${name} now ${formatWorkdays(duration)}`;
