export const CSV_BOM = '﻿';
export const CSV_LINE_END = '\r\n';
export const CSV_DELIMITER = ',';
const QUOTE = '"';
const DOUBLED_QUOTE = '""';
const DELIMITERS = Object.freeze([',', ';', '\t']);
const NEEDS_QUOTES = /[",;\t\r\n]|^\s|\s$/;

export class CsvFormatError extends Error {
  constructor(line, problem) {
    super(`Line ${line}: ${problem}`);
    this.name = 'CsvFormatError';
    this.line = line;
  }
}

export const CSV_DELIMITERS = DELIMITERS;

const quoted = (cell) => (NEEDS_QUOTES.test(cell) ? `${QUOTE}${cell.replaceAll(QUOTE, DOUBLED_QUOTE)}${QUOTE}` : cell);

export const toCsv = (rows, delimiter = CSV_DELIMITER) => {
  if (!DELIMITERS.includes(delimiter)) throw new RangeError(`Unknown CSV delimiter "${delimiter}"`);
  const lines = rows.map((row) => row.map((cell) => quoted(String(cell).replace(/\r\n?/g, '\n'))).join(delimiter));
  return `${CSV_BOM}${lines.join(CSV_LINE_END)}${CSV_LINE_END}`;
};

const withoutBom = (text) => (text.startsWith(CSV_BOM) ? text.slice(CSV_BOM.length) : text);

const headerLine = (text) => {
  let inQuotes = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === QUOTE) inQuotes = !inQuotes;
    else if (!inQuotes && (character === '\n' || character === '\r')) return text.slice(0, index);
  }
  return text;
};

const countOutsideQuotes = (line, delimiter) => {
  let inQuotes = false;
  let count = 0;
  for (const character of line) {
    if (character === QUOTE) inQuotes = !inQuotes;
    else if (!inQuotes && character === delimiter) count += 1;
  }
  return count;
};

export const detectDelimiter = (text) => {
  const header = headerLine(withoutBom(text));
  const counts = DELIMITERS.map((delimiter) => ({ delimiter, count: countOutsideQuotes(header, delimiter) }));
  const best = counts.reduce((winner, entry) => (entry.count > winner.count ? entry : winner));
  return best.count > 0 ? best.delimiter : CSV_DELIMITER;
};

export const parseCsv = (input) => {
  const text = withoutBom(input);
  const delimiter = detectDelimiter(text);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  let index = 0;
  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    rows.push({ line: rowLine, cells: row });
    row = [];
  };
  while (index < text.length) {
    const character = text[index];
    if (inQuotes) {
      if (character === QUOTE && text[index + 1] === QUOTE) {
        cell += QUOTE;
        index += 1;
      } else if (character === QUOTE) {
        inQuotes = false;
      } else if (character === '\r' && text[index + 1] === '\n') {
        cell += '\n';
        line += 1;
        index += 1;
      } else {
        if (character === '\n') line += 1;
        cell += character;
      }
    } else if (character === QUOTE && cell === '') {
      inQuotes = true;
    } else if (character === delimiter) {
      endCell();
    } else if (character === '\r' || character === '\n') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      endRow();
      line += 1;
      rowLine = line;
    } else {
      cell += character;
    }
    index += 1;
  }
  if (inQuotes) throw new CsvFormatError(rowLine, 'a quoted cell is never closed');
  if (cell !== '' || row.length > 0) endRow();
  return { delimiter, rows: rows.filter((entry) => entry.cells.some((value) => value.trim() !== '')) };
};

const BOM_HIGH_BYTE = 0xfe;
const BOM_LOW_BYTE = 0xff;
const UTF8_BOM = Object.freeze([...new TextEncoder().encode(CSV_BOM)]);
const UTF16_LE_BOM = Object.freeze([BOM_LOW_BYTE, BOM_HIGH_BYTE]);
const UTF16_BE_BOM = Object.freeze([BOM_HIGH_BYTE, BOM_LOW_BYTE]);
export const CSV_ENCODINGS = Object.freeze({
  utf8: 'utf-8',
  utf16le: 'utf-16le',
  utf16be: 'utf-16be',
  windows1252: 'windows-1252',
});

const startsWithBytes = (bytes, prefix) => prefix.every((byte, index) => bytes[index] === byte);

const decodeWith = (encoding, bytes, fatal = false) => new TextDecoder(encoding, { fatal }).decode(bytes);

export const decodeCsvBytes = (buffer) => {
  const bytes = new Uint8Array(buffer);
  if (startsWithBytes(bytes, UTF8_BOM)) return { text: decodeWith(CSV_ENCODINGS.utf8, bytes), encoding: CSV_ENCODINGS.utf8 };
  if (startsWithBytes(bytes, UTF16_LE_BOM)) {
    return { text: decodeWith(CSV_ENCODINGS.utf16le, bytes), encoding: CSV_ENCODINGS.utf16le };
  }
  if (startsWithBytes(bytes, UTF16_BE_BOM)) {
    return { text: decodeWith(CSV_ENCODINGS.utf16be, bytes), encoding: CSV_ENCODINGS.utf16be };
  }
  try {
    return { text: decodeWith(CSV_ENCODINGS.utf8, bytes, true), encoding: CSV_ENCODINGS.utf8 };
  } catch {
    return { text: decodeWith(CSV_ENCODINGS.windows1252, bytes), encoding: CSV_ENCODINGS.windows1252 };
  }
};
