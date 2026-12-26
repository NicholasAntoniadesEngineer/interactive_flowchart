import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { csvProjectId, importErrorText, importSummaryText, isCsvFile } from '../src/app/csvImport.js';

const MANY_ERRORS = 8;
const summaryOf = (overrides) => ({
  baselineMatched: true,
  revisionMatches: true,
  changed: [],
  added: [],
  removed: [],
  missing: [],
  moved: 0,
  finish: '2026-12-22',
  unchanged: false,
  ...overrides,
});

describe('CSV import helpers', () => {
  test('a CSV file is known by its name or its type', () => {
    assert.equal(isCsvFile({ name: 'Plan.CSV', type: '' }), true);
    assert.equal(isCsvFile({ name: 'export', type: 'text/csv' }), true);
    assert.equal(isCsvFile({ name: 'plan.json', type: 'application/json' }), false);
  });

  test('the chart id comes from the Project row, whatever the column order and delimiter', () => {
    assert.equal(csvProjectId('﻿Type,Name,ID\r\nProject,Plan,chart-1\r\nTask,A,t1\r\n'), 'chart-1');
    assert.equal(csvProjectId('id;name;TYPE\nchart-2;Plan;project\n'), 'chart-2');
    assert.equal(csvProjectId('Name,Days\nA,3\n'), null);
    assert.equal(csvProjectId('Type,Name,ID\nTask,A,t1\n'), null);
  });

  test('the summary names what changes and what is kept', () => {
    const text = importSummaryText(
      {
        summary: summaryOf({
          revisionMatches: false,
          changed: ['A', 'B', 'C', 'D'],
          added: ['New'],
          missing: ['Old'],
          moved: 1,
        }),
        warnings: ['Row 3 "B": Start is earlier than its links allow.'],
      },
    );
    assert.equal(
      text,
      [
        'This file was exported from an earlier version of this chart.',
        'Changes 4 tasks: A, B, C and 1 more.',
        'Adds 1 task: New.',
        'Keeps, though not in the file, 1 task: Old.',
        '1 task changes dates.',
        'Finish: 2026-12-22.',
        'Row 3 "B": Start is earlier than its links allow.',
      ].join('\n'),
    );
    assert.match(
      importSummaryText({ summary: summaryOf({ missing: ['Old'], removed: ['Old'] }), warnings: [] }),
      /^Removes 1 task: Old\.\nFinish/,
    );
  });

  test('long lists of problems are cut short', () => {
    const errors = Array.from({ length: MANY_ERRORS }, (_, index) => `Row ${index}: bad`);
    const lines = importErrorText(errors).split('\n');
    assert.equal(lines.at(-1), '2 more problems.');
  });
});
