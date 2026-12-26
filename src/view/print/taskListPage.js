import { html } from '../dom.js';
import { STATUS_LABELS } from '../format.js';
import { formatTableDate } from './printFormat.js';

const CONTINUED_SUFFIX = ' (continued)';
const LIST_SEPARATOR = ', ';
const EMPTY_CELL = '';

const COLUMNS = Object.freeze([
  { id: 'number', label: '#' },
  { id: 'task', label: 'Task' },
  { id: 'group', label: 'Group' },
  { id: 'owner', label: 'Owner' },
  { id: 'start', label: 'Start' },
  { id: 'finish', label: 'Finish' },
  { id: 'days', label: 'Days' },
  { id: 'depends', label: 'Depends on' },
  { id: 'status', label: 'Status' },
  { id: 'notes', label: 'Notes', optional: true },
]);

export const rowKeyOf = (row) => `${row.kind}:${row.id}`;

const columnsFor = (notes) => COLUMNS.filter((column) => notes || !column.optional);

const cellValue = (row, columnId) => {
  switch (columnId) {
    case 'number':
      return String(row.number);
    case 'task':
      return row.task.name;
    case 'group':
      return row.phase.name;
    case 'owner':
      return row.task.owner;
    case 'start':
      return formatTableDate(row.span.start);
    case 'finish':
      return formatTableDate(row.finishDay);
    case 'days':
      return String(row.workdays);
    case 'depends':
      return row.dependsOnNumbers.join(LIST_SEPARATOR);
    case 'status':
      return STATUS_LABELS[row.task.status];
    case 'notes':
      return row.task.notes;
    default:
      throw new RangeError(`Unknown column "${columnId}"`);
  }
};

const cellText = (text) => html('div', { class: 'print-cell-text' }, text);

const taskRowElement = (row, columns, alternate, oversize) => {
  const classes = ['print-table-row'];
  if (alternate) classes.push('is-alternate');
  if (oversize) classes.push('is-oversize');
  if (row.summary) classes.push('is-summary');
  if (!row.summary && row.span.critical) classes.push('is-critical');
  return html(
    'tr',
    { class: classes.join(' '), dataset: { rowKey: rowKeyOf(row) } },
    columns.map((column) =>
      html(
        'td',
        {
          class: `print-cell print-cell-${column.id}`,
          style: column.id === 'task' ? { '--depth': String(row.depth) } : null,
        },
        cellText(cellValue(row, column.id) || EMPTY_CELL),
      ),
    ),
  );
};

const groupRowElement = (row, columns, continued) =>
  html(
    'tr',
    { class: 'print-table-group', dataset: { rowKey: rowKeyOf(row) }, style: { '--group-color': row.phase.color } },
    html(
      'td',
      { class: 'print-cell print-cell-group-name', colSpan: columns.length },
      cellText(continued ? `${row.phase.name}${CONTINUED_SUFFIX}` : row.phase.name),
    ),
  );

export const taskListTable = ({ entries, notes, alternateIds }) => {
  const columns = columnsFor(notes);
  return html(
    'table',
    { class: notes ? 'print-table has-notes' : 'print-table' },
    html(
      'colgroup',
      null,
      columns.map((column) => html('col', { class: `print-col-${column.id}` })),
    ),
    html(
      'thead',
      null,
      html(
        'tr',
        null,
        columns.map((column) =>
          html('th', { class: `print-cell print-cell-${column.id}`, scope: 'col' }, column.label),
        ),
      ),
    ),
    html(
      'tbody',
      null,
      entries.map(({ row, continued, oversize }) =>
        row.kind === 'phase'
          ? groupRowElement(row, columns, continued)
          : taskRowElement(row, columns, alternateIds.has(row.id), oversize),
      ),
    ),
  );
};

export const isRowClipped = (tableRow) =>
  [...tableRow.querySelectorAll('.print-cell-text')].some((text) => text.scrollHeight > text.clientHeight);
