import { isIsoDate } from '../domain/calendar.js';
import { COLUMNS, COLUMN_KEYS, EXPORTED_SEPARATOR, HEADER_ALIASES } from './chartCsvFormat.js';
import { CSV_BOM, CsvFormatError, parseCsv } from './csvText.js';
import {
  DATE_ORDERS,
  cleanCell,
  escapeText,
  isAmbiguousDate,
  isSpreadsheetError,
  localeDateOrder,
  orderEvidence,
  parseSpreadsheetDate,
  unescapeText,
} from './csvValues.js';

const HEADER_SCAN_LINES = 5;
const LINE_BREAK = /\r\n|\r|\n/g;
const CELL_LINE_END = /\r\n?/g;
const CELL_LINE_BREAK = '\n';
const SEP_LINE = /^sep=.?$/i;
const REQUIRED_COLUMN = 'name';
const WHOLE_NUMBER = /^\d+$/;
const SIGNED_WHOLE = /^[+-]?\d+$/;
const PERCENT_SUFFIX = /\s*%$/;
const DATE_KEYS = Object.freeze(['start', 'finish', 'notBefore']);
const EXPORTED_DATE_KEYS = Object.freeze(['start', 'finish']);
const EXPORTED_PARTS = 3;
const LATIN1_MAX = 0xff;
const WINDOWS_1252_EXTRAS = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const LOST_CHARACTER = '?';
const CANONICAL_WHOLE = /^(?:0|[1-9]\d{0,14})$/;
const NUMBER_LIKE = /^[+-]?[\d.,]*\d\s*%?$/;
const FRACTION_LIKE = /^\d+\s*[/-]\s*\d+$/;
const SCIENTIFIC_LIKE = /^[+-]?\d+(?:[.,]\d+)?e[+-]?\d+$/i;
const MONTH_CODE_LIKE = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s-]?\d{1,4}$/i;
const MONTH_NAMES = Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
const ISO_PARTS = /^(\d{4})-(\d{2})-(\d{2})$/;
const ORDER_WORDS = Object.freeze({
  [DATE_ORDERS.dayFirst]: 'day/month/year',
  [DATE_ORDERS.monthFirst]: 'month/day/year',
});

export const CELL_STATES = Object.freeze({ absent: 'absent', blank: 'blank', value: 'value' });

const ABSENT = Object.freeze({ state: CELL_STATES.absent, value: null });
const BLANK = Object.freeze({ state: CELL_STATES.blank, value: null });
const valueOf = (value) => ({ state: CELL_STATES.value, value });

export const hasValue = (cell) => cell.state === CELL_STATES.value;

export const formatDate = (iso) => {
  const [, year, month, day] = ISO_PARTS.exec(iso);
  return `${Number(day)} ${MONTH_NAMES[Number(month) - 1]} ${year}`;
};

export const singleLine = (text) => cleanCell(text);

export const multiLine = (text) => text.replace(CELL_LINE_END, CELL_LINE_BREAK).trim();

const survivesWindows1252 = (character) =>
  character.codePointAt(0) <= LATIN1_MAX || WINDOWS_1252_EXTRAS.includes(character);

const lossyBy = (parts) => parts.map((part) => (survivesWindows1252(part) ? part : LOST_CHARACTER)).join('');

const lossyForms = (text) => [lossyBy([...text]), lossyBy(text.split(''))];

export const textUnchanged = (cell, stored, normalize) => {
  const shown = normalize(cell);
  const plain = normalize(stored);
  const guarded = normalize(escapeText(stored));
  const unguarded = normalize(unescapeText(cell.trim()));
  return (
    [plain, guarded, ...lossyForms(plain), ...lossyForms(guarded)].includes(shown) ||
    [plain, ...lossyForms(plain)].includes(unguarded)
  );
};

export const typedText = (cell, normalize) => normalize(unescapeText(cell.trim()));

export const looksCoercible = (stored) => {
  const text = cleanCell(stored);
  if (text === '' || CANONICAL_WHOLE.test(text)) return false;
  return (
    NUMBER_LIKE.test(text) ||
    FRACTION_LIKE.test(text) ||
    SCIENTIFIC_LIKE.test(text) ||
    MONTH_CODE_LIKE.test(text) ||
    parseSpreadsheetDate(text, DATE_ORDERS.dayFirst) !== null
  );
};

const lineStarts = (text) => [0, ...[...text.matchAll(LINE_BREAK)].map((match) => match.index + match[0].length)];

const headerCellsOf = (line) => {
  try {
    return parseCsv(line).rows[0]?.cells ?? [];
  } catch (error) {
    if (error instanceof CsvFormatError) return [];
    throw error;
  }
};

const headerKeyOf = (cell) => {
  const label = cleanCell(cell).toLowerCase();
  return COLUMN_KEYS.find((key) => COLUMNS[key].toLowerCase() === label) ?? HEADER_ALIASES[label] ?? null;
};

const locateHeader = (text) => {
  const starts = lineStarts(text).slice(0, HEADER_SCAN_LINES);
  for (const [index, start] of starts.entries()) {
    const end = starts[index + 1] ?? text.length;
    const cells = headerCellsOf(text.slice(start, end));
    if (cells.some((cell) => headerKeyOf(cell) === REQUIRED_COLUMN)) return { index, start, starts };
  }
  return null;
};

const columnsOf = (headerCells, report) => {
  const columns = new Map();
  for (const [index, cell] of headerCells.entries()) {
    const label = cleanCell(cell);
    const key = headerKeyOf(cell);
    if (label === '') continue;
    if (key === null) report.warnings.push(`Column "${label}" is not known and was ignored.`);
    else if (columns.has(key)) report.warnings.push(`Column ${COLUMNS[key]} appears twice. The first one was used.`);
    else columns.set(key, index);
  }
  return columns;
};

const cellText = (raw) => raw.replace(CELL_LINE_END, CELL_LINE_BREAK).trim();

const lineBreaksIn = (cells) => cells.reduce((count, cell) => count + cell.split(CELL_LINE_BREAK).length - 1, 0);

export const readTable = (input, report) => {
  const text = input.startsWith(CSV_BOM) ? input.slice(CSV_BOM.length) : input;
  const header = locateHeader(text);
  if (!header) {
    report.errors.push(`The file has no ${COLUMNS.name} column.`);
    return null;
  }
  for (const [index, start] of header.starts.slice(0, header.index).entries()) {
    const line = text.slice(start, header.starts[index + 1]).trim();
    if (line !== '' && !SEP_LINE.test(line)) {
      report.warnings.push(`Row ${index + 1} is above the header and was ignored.`);
    }
  }
  let parsed;
  try {
    parsed = parseCsv(text.slice(header.start));
  } catch (error) {
    if (!(error instanceof CsvFormatError)) throw error;
    report.errors.push(`Row ${error.line + header.index}: a quoted cell is never closed.`);
    return null;
  }
  const [headerRow, ...dataRows] = parsed.rows;
  const columns = columnsOf(headerRow.cells, report);
  let wrapped = lineBreaksIn(headerRow.cells);
  const rows = dataRows.map((dataRow) => {
    const number = dataRow.line + header.index - wrapped;
    wrapped += lineBreaksIn(dataRow.cells);
    const cells = Object.fromEntries(
      COLUMN_KEYS.map((key) => {
        if (!columns.has(key)) return [key, null];
        const value = cellText(dataRow.cells[columns.get(key)] ?? '');
        if (!isSpreadsheetError(value)) return [key, value];
        report.warnings.push(`Row ${number}, ${COLUMNS[key]}: ${value} is a spreadsheet error. The value was kept.`);
        return [key, null];
      }),
    );
    return { number, cells };
  });
  return { rows, columns: new Set(columns.keys()) };
};

export const readText = (row, key) => {
  const text = row.cells[key];
  if (text === null) return ABSENT;
  return text === '' ? BLANK : valueOf(text);
};

const fail = (report, row, key, problem) => {
  report.errors.push(`Row ${row.number}, ${COLUMNS[key]}: ${problem}`);
  return ABSENT;
};

export const readWhole = (row, key, report) => {
  const cell = readText(row, key);
  if (!hasValue(cell)) return cell;
  const text = cleanCell(cell.value);
  if (WHOLE_NUMBER.test(text)) return valueOf(Number(text));
  return fail(report, row, key, `"${text}" is not a whole number.`);
};

export const readPercent = (row, key, limits, report) => {
  const cell = readText(row, key);
  if (!hasValue(cell)) return cell;
  const text = cleanCell(cell.value).replace(PERCENT_SUFFIX, '');
  if (!SIGNED_WHOLE.test(text)) {
    return fail(report, row, key, `"${cell.value}" is not a whole number from ${limits.minimum} to ${limits.maximum}.`);
  }
  const value = Number(text);
  if (value < limits.minimum || value > limits.maximum) {
    return fail(report, row, key, `${value} is not between ${limits.minimum} and ${limits.maximum}.`);
  }
  return valueOf(value);
};

export const readDate = (row, key, order, report) => {
  const cell = readText(row, key);
  if (!hasValue(cell)) return cell;
  const iso = parseSpreadsheetDate(cell.value, order);
  return iso === null ? fail(report, row, key, `"${cell.value}" is not a date.`) : valueOf(iso);
};

export const parseExported = (text) => {
  if (text === null) return null;
  const parts = text.split(EXPORTED_SEPARATOR).map((part) => part.trim());
  if (parts.length !== EXPORTED_PARTS) return null;
  const [start, finish, days] = parts;
  if (!isIsoDate(start) || !isIsoDate(finish) || !WHOLE_NUMBER.test(days)) return null;
  return { start, finish, days: Number(days) };
};

const dateCellsOf = (rows) =>
  rows.flatMap((row) =>
    DATE_KEYS.filter((key) => row.cells[key]).map((key) => ({ row, key, text: row.cells[key] })),
  );

const scoreAgainstExported = (rows, order) =>
  rows.reduce((score, row) => {
    const exported = parseExported(row.cells.exported);
    if (!exported) return score;
    return (
      score +
      EXPORTED_DATE_KEYS.filter(
        (key) =>
          row.cells[key] &&
          isAmbiguousDate(row.cells[key]) &&
          parseSpreadsheetDate(row.cells[key], order) === exported[key],
      ).length
    );
  }, 0);

const scoreFinishAfterStart = (rows, order) =>
  rows.filter((row) => {
    if (!row.cells.start || !row.cells.finish) return false;
    const start = parseSpreadsheetDate(row.cells.start, order);
    const finish = parseSpreadsheetDate(row.cells.finish, order);
    return start !== null && finish !== null && finish >= start;
  }).length;

const higherScore = (rows, score) => {
  const dayFirst = score(rows, DATE_ORDERS.dayFirst);
  const monthFirst = score(rows, DATE_ORDERS.monthFirst);
  if (dayFirst === monthFirst) return null;
  return dayFirst > monthFirst ? DATE_ORDERS.dayFirst : DATE_ORDERS.monthFirst;
};

const whereOf = (cell) => `Row ${cell.row.number}, ${COLUMNS[cell.key]}: "${cell.text}"`;

export const decideDateOrder = (rows, locale, report) => {
  const cells = dateCellsOf(rows);
  const proven = cells.map((cell) => ({ ...cell, order: orderEvidence(cell.text) }));
  const dayFirst = proven.find((cell) => cell.order === DATE_ORDERS.dayFirst);
  const monthFirst = proven.find((cell) => cell.order === DATE_ORDERS.monthFirst);
  if (dayFirst && monthFirst) {
    report.errors.push(
      `${whereOf(dayFirst)} is day first, but ${whereOf(monthFirst)} is month first. Use one date format.`,
    );
    return null;
  }
  if (dayFirst || monthFirst) return { order: (dayFirst ?? monthFirst).order, guessed: false };
  if (!cells.some((cell) => isAmbiguousDate(cell.text))) return { order: null, guessed: false };
  const scored = higherScore(rows, scoreAgainstExported) ?? higherScore(rows, scoreFinishAfterStart);
  if (scored) return { order: scored, guessed: false };
  const order = localeDateOrder(locale);
  report.warnings.push(`Dates were read as ${ORDER_WORDS[order]}, from this computer's region. Check them.`);
  return { order, guessed: true };
};
