import { html } from './dom.js';
import { STATUS_LABELS } from './format.js';
import { icon, statusIconName } from './icons.js';
import { CARD_LAYOUT, PICK_STATES } from './listRowModel.js';
import {
  milestoneGlyph,
  nameField,
  phaseSwatch,
  pinGlyph,
  rowAriaLevel,
  rowKey,
  toggleButton,
} from './tableRows.js';
import { statusToggle } from './taskMenu.js';

const CRITICAL_TIP = 'On the critical path: a delay here delays the finish';

const statusButton = (row, details, handlers) => {
  const toggle = statusToggle(details);
  return html(
    'button',
    {
      type: 'button',
      class: 'row-status',
      dataset: { status: details.status },
      tabIndex: -1,
      'aria-label': `${STATUS_LABELS[details.status]}. ${toggle.label}`,
      'data-tip': toggle.tip,
      onClick: (event) => {
        event.stopPropagation();
        handlers.toggleStatus(row);
      },
    },
    icon(statusIconName(details.status)),
  );
};

const statusGlyph = (details) =>
  html(
    'span',
    {
      class: 'row-status',
      dataset: { status: details.status },
      'data-tip': `Status: ${STATUS_LABELS[details.status].toLowerCase()}`,
    },
    icon(statusIconName(details.status)),
    html('span', { class: 'visually-hidden' }, STATUS_LABELS[details.status]),
  );

const checkGlyph = () =>
  html(
    'span',
    { class: 'row-check', 'aria-hidden': 'true' },
    icon('checkCircleEmpty'),
    icon('checkCircle'),
  );

const taskLead = (row, details, handlers) => {
  if (details.pick === PICK_STATES.select) return checkGlyph();
  if (details.summary) return toggleButton(row, details, handlers);
  if (details.pick) return statusGlyph(details);
  return statusButton(row, details, handlers);
};

const criticalMarker = () =>
  html('span', { class: 'list-critical', 'data-tip': CRITICAL_TIP }, icon('critical'), html('span', null, 'Critical'));

const titleLine = (row, details, handlers) =>
  html(
    'span',
    { class: 'list-title' },
    details.milestone ? milestoneGlyph() : null,
    nameField(row, details, handlers),
  );

const metaLine = (details) =>
  html(
    'span',
    { class: 'list-meta' },
    details.pin ? pinGlyph(details.pin) : null,
    html('span', { class: 'list-meta-text' }, details.meta),
    details.critical ? criticalMarker() : null,
  );

const taskCell = (row, details, handlers) => [
  taskLead(row, details, handlers),
  titleLine(row, details, handlers),
  details.layout === CARD_LAYOUT ? metaLine(details) : null,
];

const groupCell = (row, details, handlers) => [
  toggleButton(row, details, handlers),
  phaseSwatch(details.color),
  nameField(row, details, handlers),
  html('span', { class: 'row-count', 'data-tip': 'Tasks in this group' }, String(details.count)),
  details.range ? html('span', { class: 'list-range', 'data-tip': 'First start to last finish' }, details.range) : null,
];

const progressLine = (details) =>
  details.progress > 0 ? html('span', { class: 'list-progress', 'aria-hidden': 'true' }) : null;

const rowClass = (row, details) =>
  [
    'table-row',
    `table-row--${row.kind}`,
    details.summary ? 'table-row--summary' : null,
    'list-row',
    `list-row--${details.layout}`,
  ]
    .filter(Boolean)
    .join(' ');

const rowStyle = (row, details) => ({
  ...(details.layout === CARD_LAYOUT ? {} : { top: `${row.top}px` }),
  height: `${row.height}px`,
  '--row-depth': String(row.depth),
  '--phase-color': details.color,
  ...(row.kind === 'task' ? { '--row-progress': String(details.progress) } : {}),
});

export const buildListRow = (row, details, handlers) => {
  const task = row.kind === 'task';
  return html(
    'div',
    {
      class: rowClass(row, details),
      role: 'row',
      dataset: details.pick ? { rowKey: rowKey(row), pick: details.pick } : { rowKey: rowKey(row) },
      'aria-level': rowAriaLevel(row),
      'aria-expanded': row.hasChildren ? String(!details.collapsed) : null,
      style: rowStyle(row, details),
      onKeydown: handlers.onRowKeydown(row),
    },
    html(
      'div',
      { class: 'list-cell', role: 'gridcell' },
      task ? taskCell(row, details, handlers) : groupCell(row, details, handlers),
    ),
    task ? progressLine(details) : null,
  );
};
