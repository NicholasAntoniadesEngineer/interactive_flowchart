import {
  COLUMN_KEYS,
  CSV_COLUMNS,
  CSV_EXTENSION,
  DEPENDS_SEPARATOR,
  FIRST_NUMBER,
  NO_LABEL,
  REVISION_PREFIX,
  ROW_TYPES,
  STATUS_LABELS,
  YES_LABEL,
  computedCells,
  exportedCell,
  outlineOf,
} from './chartCsvFormat.js';
import { importChartCsv } from './chartCsvImport.js';
import { CSV_DELIMITERS, toCsv } from './csvText.js';
import { escapeText } from './csvValues.js';
import { slugify } from './fileTransfer.js';

const DECIMAL_PROBE = 1.1;
const DECIMAL_COMMA = ',';
const COMMA_DELIMITER = ',';
const SEMICOLON_DELIMITER = ';';
const JSON_SUFFIX = /\.json$/i;
const REPOSITORY_ORIGIN = 'repository';

export { CSV_COLUMNS, importChartCsv };

export const csvDelimiterFor = (locale) => {
  const decimal = new Intl.NumberFormat(locale).formatToParts(DECIMAL_PROBE).find((part) => part.type === 'decimal');
  return decimal?.value === DECIMAL_COMMA ? SEMICOLON_DELIMITER : COMMA_DELIMITER;
};

export const csvFilename = (chart, origin) =>
  origin.kind === REPOSITORY_ORIGIN
    ? `${origin.file.replace(JSON_SUFFIX, '')}${CSV_EXTENSION}`
    : `${slugify(chart.title)}${CSV_EXTENSION}`;

const rowOf = (cells) => COLUMN_KEYS.map((key) => String(cells[key] ?? ''));

const spanColumns = (cells) => (cells ? { start: cells.start, finish: cells.finish, days: cells.days } : {});

export const exportChartCsv = (chart, { delimiter, revision }) => {
  if (!CSV_DELIMITERS.includes(delimiter)) throw new RangeError(`Unknown CSV delimiter "${delimiter}"`);
  if (typeof revision !== 'string' || revision === '') throw new TypeError('A CSV export needs the chart revision');
  const computed = computedCells(chart);
  const outline = outlineOf(chart);
  const numbers = new Map(
    outline.flatMap((group) => group.tasks).map((task, index) => [task.id, index + FIRST_NUMBER]),
  );
  const projectRow = rowOf({
    type: ROW_TYPES.project,
    name: escapeText(chart.title),
    ...spanColumns(computed.project),
    skipWeekends: chart.skipWeekends ? YES_LABEL : NO_LABEL,
    id: chart.id,
    exported: `${REVISION_PREFIX}${revision}`,
  });
  const groupRows = outline.flatMap(({ phase, tasks }) => {
    const phaseCells = computed.phases.get(phase.id);
    const groupRow = rowOf({
      type: ROW_TYPES.group,
      name: escapeText(phase.name),
      ...spanColumns(phaseCells),
      colour: phase.color,
      gapRows: phase.gapRows,
      id: phase.id,
      exported: exportedCell(phaseCells),
    });
    const taskRows = tasks.map((task) => {
      const cells = computed.tasks.get(task.id);
      return rowOf({
        type: task.milestone ? ROW_TYPES.milestone : ROW_TYPES.task,
        number: numbers.get(task.id),
        name: escapeText(task.name),
        group: escapeText(phase.name),
        parent: task.parentId === null ? '' : numbers.get(task.parentId),
        owner: escapeText(task.owner),
        ...spanColumns(cells),
        dependsOn: task.dependsOn.map((id) => numbers.get(id)).join(DEPENDS_SEPARATOR),
        notBefore: task.startNoEarlierThan ?? '',
        status: STATUS_LABELS[task.status],
        progress: task.progressPercent,
        cost: escapeText(task.cost),
        notes: escapeText(task.notes),
        id: task.id,
        exported: exportedCell(cells),
      });
    });
    return [groupRow, ...taskRows];
  });
  return toCsv([[...CSV_COLUMNS], projectRow, ...groupRows], delimiter);
};
