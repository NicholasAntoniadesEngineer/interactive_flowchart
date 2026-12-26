import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  CSV_BOM,
  CSV_ENCODINGS,
  CsvFormatError,
  decodeCsvBytes,
  detectDelimiter,
  parseCsv,
  toCsv,
} from '../src/persistence/csvText.js';

const HEADER_LINE = 1;
const MULTILINE_ROW_LINE = 3;
const LAST_ROW_LINE = 6;
const ROW_START_LINES = Object.freeze([HEADER_LINE, MULTILINE_ROW_LINE, LAST_ROW_LINE]);
const OPEN_QUOTE_LINE = 2;
const cellsOf = (text) => parseCsv(text).rows.map((row) => row.cells);

describe('CSV text', () => {
  test('writes a BOM, CRLF lines and quotes only the cells that need it', () => {
    const text = toCsv([
      ['Name', 'Notes'],
      ['A, b', 'say "hi"'],
      ['plain', 'two\nlines'],
    ]);
    assert.ok(text.startsWith(CSV_BOM));
    assert.equal(text, `${CSV_BOM}Name,Notes\r\n"A, b","say ""hi"""\r\nplain,"two\nlines"\r\n`);
  });

  test('reads back exactly what it writes', () => {
    const rows = [
      ['Type', 'Name', 'Notes'],
      ['Task', ' leading space', 'semi; colon\ttab'],
      ['Task', '', '"quoted"\nand more'],
    ];
    assert.deepEqual(cellsOf(toCsv(rows)), rows);
  });

  test('accepts no BOM, LF or CR endings, and semicolon or tab delimiters', () => {
    assert.deepEqual(cellsOf('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
    assert.deepEqual(cellsOf('a;b\r1;"x;y"\r'), [['a', 'b'], ['1', 'x;y']]);
    assert.deepEqual(cellsOf('a\tb\n1\t2\n'), [['a', 'b'], ['1', '2']]);
    assert.equal(detectDelimiter('"a,b";c;d\n'), ';');
  });

  test('a CRLF inside a quoted cell becomes one line break', () => {
    assert.deepEqual(cellsOf('a\r\n"x\r\ny"\r\n'), [['a'], ['x\ny']]);
  });

  test('blank lines are dropped and each row keeps the line it started on', () => {
    const { rows } = parseCsv('a,b\n\n"multi\nline",c\n,\nlast,row\n');
    assert.deepEqual(rows.map((row) => row.line), ROW_START_LINES);
  });

  test('an unclosed quote names its line', () => {
    assert.throws(() => parseCsv('a\n"open,b\n'), (error) => error instanceof CsvFormatError && error.line === OPEN_QUOTE_LINE);
  });
});

describe('decoding a returned CSV file', () => {
  const bytesOf = (...parts) => new Uint8Array(parts.flat());
  const UTF8_BOM = [...new TextEncoder().encode(CSV_BOM)];
  const E_ACUTE_1252 = 0xe9;

  test('UTF-8 with or without a BOM', () => {
    const plain = new TextEncoder().encode('Café,—');
    assert.deepEqual(decodeCsvBytes(plain), { text: 'Café,—', encoding: CSV_ENCODINGS.utf8 });
    assert.equal(decodeCsvBytes(bytesOf(UTF8_BOM, [...plain])).text, 'Café,—');
  });

  test('a legacy Excel save falls back to Windows-1252 and says so', () => {
    const latin = bytesOf([...new TextEncoder().encode('Caf')], [E_ACUTE_1252]);
    assert.deepEqual(decodeCsvBytes(latin), { text: 'Café', encoding: CSV_ENCODINGS.windows1252 });
  });

  test('UTF-16 with a BOM', () => {
    const text = 'a\tb';
    const utf16 = new Uint8Array(new Uint16Array([CSV_BOM.charCodeAt(0), ...[...text].map((character) => character.charCodeAt(0))]).buffer);
    assert.equal(decodeCsvBytes(utf16).text.replace(CSV_BOM, ''), text);
  });
});
