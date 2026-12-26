import { STATUS_LABELS, formatFullDate, formatWorkdays } from '../format.js';
import { isPointShape } from './barGeometry.js';

const rangeOf = (span, calendar) =>
  `${formatFullDate(span.start)} to ${formatFullDate(calendar.lastWorkdayBefore(span.end))}`;

const datesOf = ({ task, span, calendar }) =>
  isPointShape(task, span) ? `Milestone ${formatFullDate(span.start)}` : rangeOf(span, calendar);

export const describeTask = ({ task, span, calendar, critical }) =>
  [
    task.name,
    datesOf({ task, span, calendar }),
    span.summary ? 'Summary' : STATUS_LABELS[task.status],
    critical && 'Critical',
    task.startNoEarlierThan && 'Pinned',
  ]
    .filter(Boolean)
    .join(', ');

const slackOf = (span) => (span.slack === 0 ? 'critical' : `${formatWorkdays(span.slack)} slack`);

export const taskTip = ({ task, span, calendar }) =>
  `${task.name}: ${
    isPointShape(task, span) ? `milestone ${formatFullDate(span.start)}` : rangeOf(span, calendar)
  }, ${slackOf(span)}`;
