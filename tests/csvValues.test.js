import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  DATE_ORDERS,
  escapeText,
  isAmbiguousDate,
  isSpreadsheetError,
  localeDateOrder,
  orderEvidence,
  parseSpreadsheetDate,
  parseYesNo,
  unescapeText,
} from '../src/persistence/csvValues.js';

const { dayFirst, monthFirst } = DATE_ORDERS;

describe('spreadsheet dates', () => {
  test('ISO and year-first dates need no order', () => {
    for (const text of ['2026-11-19', '2026/11/19', '2026.11.19', ' 2026-11-19 ']) {
      assert.equal(parseSpreadsheetDate(text, null), '2026-11-19');
    }
  });

  test('numeric dates follow the file order, with 2-digit years in this century', () => {
    assert.equal(parseSpreadsheetDate('19/11/2026', dayFirst), '2026-11-19');
    assert.equal(parseSpreadsheetDate('19.11.26', dayFirst), '2026-11-19');
    assert.equal(parseSpreadsheetDate('11/19/2026', monthFirst), '2026-11-19');
    assert.equal(parseSpreadsheetDate('1/2/26', dayFirst), '2026-02-01');
    assert.equal(parseSpreadsheetDate('1/2/26', monthFirst), '2026-01-02');
  });

  test('textual months in either order', () => {
    for (const text of ['19 Nov 2026', '19-Nov-26', 'Nov 19, 2026', 'November 19th 2026', '19 November 2026']) {
      assert.equal(parseSpreadsheetDate(text, null), '2026-11-19', text);
    }
  });

  test('an Excel serial number is a date', () => {
    assert.equal(parseSpreadsheetDate('46345', null), '2026-11-19');
  });

  test('impossible or unknown text is no date', () => {
    for (const text of ['31/02/2026', '2026-13-01', 'Smarch 3 2026', 'soon']) {
      assert.equal(parseSpreadsheetDate(text, dayFirst), null, text);
    }
    assert.equal(parseSpreadsheetDate('', dayFirst), null);
  });

  test('evidence for the order comes from a part above 12', () => {
    assert.equal(orderEvidence('19/11/2026'), dayFirst);
    assert.equal(orderEvidence('11/19/2026'), monthFirst);
    assert.equal(orderEvidence('2026-11-19'), null);
    assert.equal(isAmbiguousDate('01/02/2026'), true);
    assert.equal(isAmbiguousDate('19/11/2026'), false);
  });

  test('the locale order matches its own short date', () => {
    assert.equal(localeDateOrder('en-GB'), dayFirst);
    assert.equal(localeDateOrder('en-US'), monthFirst);
    assert.equal(localeDateOrder('de-DE'), dayFirst);
  });
});

describe('spreadsheet text', () => {
  test('text a spreadsheet would run as a formula gets one apostrophe, and loses it on the way back', () => {
    for (const text of ['=SUM(A1)', '+1 hire', '-10% scope', '@alice', '＝x', "'=already"]) {
      assert.equal(escapeText(text), `'${text}`);
      assert.equal(unescapeText(escapeText(text)), text);
    }
    assert.equal(escapeText('plain'), 'plain');
    assert.equal(unescapeText("'plain"), "'plain");
    assert.equal(unescapeText('\t=x'), '=x');
  });

  test('error values are recognised', () => {
    assert.equal(isSpreadsheetError(' #name? '), true);
    assert.equal(isSpreadsheetError('#hashtag'), false);
  });

  test('yes and no in their usual spellings', () => {
    for (const word of ['Yes', 'y', 'TRUE', '1']) assert.equal(parseYesNo(word), true);
    for (const word of ['No', 'n', 'false', '0', '']) assert.equal(parseYesNo(word), false);
    assert.equal(parseYesNo('maybe'), null);
  });
});
