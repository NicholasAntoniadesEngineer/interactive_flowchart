import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_DURATION, MAX_DURATION, PHASE_PALETTE, PROGRESS_MAX } from '../src/domain/chart.js';
import { parseChart, parseChartText, serializeChart } from '../src/domain/chartSchema.js';
import {
  CSV_COLUMNS,
  csvDelimiterFor,
  csvFilename,
  exportChartCsv,
  importChartCsv,
} from '../src/persistence/chartCsv.js';
import { CSV_BOM, parseCsv, toCsv } from '../src/persistence/csvText.js';
import { DATE_ORDERS } from '../src/persistence/csvValues.js';
import { chartRevision } from '../src/persistence/projectCatalog.js';
import { ONE_WEEK, THREE_DAYS, TWO_DAYS, buildChart, buildTask } from './fixtures.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROJECTS = join(ROOT, 'projects');
const CATALOG_FILE = 'index.json';
const REVISION = 'a'.repeat(ONE_WEEK);
const OTHER_REVISION = 'b'.repeat(ONE_WEEK);
const TODAY = '2026-11-19';
const COMMA = ',';
const SEMICOLON = ';';
const FOUR_DAYS = 4;
const SEVEN_DAYS = 7;
const TEN_DAYS = 10;
const TWELVE_DAYS = 12;
const SIXTY_PERCENT = 60;
const FIFTY_PERCENT = 50;
const HALF_BEND_SHARE = 0.5;
const HALF_BEND = [{ x: HALF_BEND_SHARE, y: 1 }];
const QUARTER_BEND_SHARE = 0.25;
const QUARTER_BEND = [{ x: QUARTER_BEND_SHARE, y: 1 }];
const OVER_LIMIT = MAX_DURATION + 1;
const OVER_PROGRESS = 140;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_TAIL = -2;
const DATE_COLUMNS = Object.freeze(['Start', 'Finish', 'Not before']);
const RANDOM_SEED = 20261119;
const RANDOM_MULTIPLIER = 48271;
const RANDOM_INCREMENT = 11;
const RANDOM_MODULUS = 2147483647;
const RANDOM_ROUNDS = 1500;
const RANDOM_EDITS = 4;
const RANDOM_ACTIONS = 8;
const REMOVAL_CHOICES = 3;
const PAIR = 2;
const RANDOM_CELLS = Object.freeze([
  '',
  '1',
  '2',
  '3',
  '0',
  '9',
  '2; 3',
  '1,4',
  'A',
  'B; Build work',
  'Plan',
  'Build',
  'New',
  'Task',
  'Milestone',
  'Group',
  'Project',
  '2026-11-30',
  '2026-11-18',
  '30/11/2026',
  '11/30/2026',
  '01/02/2026',
  'Done',
  'blocked',
  '50',
  'Yes',
  'No',
  'a',
  's',
  'plan',
  'p1',
  '#NAME?',
  "'=x",
  '2026-11-23|2026-11-27|5',
]);

const idMaker = () => {
  let count = 0;
  return (prefix) => {
    count += 1;
    return `${prefix}-new-${count}`;
  };
};

const sheetOf = (text) => {
  const [header, ...body] = parseCsv(text).rows.map((row) => row.cells);
  return {
    header,
    records: body.map((cells) => Object.fromEntries(header.map((label, index) => [label, cells[index] ?? '']))),
  };
};

const textOf = ({ header, records }, delimiter = COMMA) =>
  toCsv([header, ...records.map((record) => header.map((label) => record[label] ?? ''))], delimiter);

const named = (sheet, taskName) => sheet.records.find((record) => record.Name === taskName);

const exported = (chart, delimiter = COMMA) => exportChartCsv(chart, { delimiter, revision: REVISION });

const imported = (text, baseline, overrides = {}) =>
  importChartCsv({
    text,
    baseline,
    baselineRevision: baseline ? REVISION : null,
    locale: 'en-GB',
    filename: 'Plan.csv',
    removeMissing: null,
    newId: idMaker(),
    today: TODAY,
    ...overrides,
  });

const reimport = (chart, mutate, overrides = {}) => {
  const sheet = sheetOf(exported(chart));
  mutate(sheet);
  return imported(textOf(sheet), chart, overrides);
};

const taskOf = (result, id) => result.chart.tasks.find((task) => task.id === id);

const assertUntouched = (result, chart) => {
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(serializeChart(result.chart), serializeChart(chart));
  assert.equal(result.summary.unchanged, true);
  assert.deepEqual(
    [result.summary.changed, result.summary.added, result.summary.removed, result.summary.missing, result.summary.moved],
    [[], [], [], [], 0],
  );
};

const repositoryCharts = () =>
  readdirSync(PROJECTS)
    .filter((file) => file.endsWith('.json') && file !== CATALOG_FILE)
    .map((file) => ({ file, chart: parseChartText(readFileSync(join(PROJECTS, file), 'utf8')) }));

const syntheticChart = (overrides = {}) =>
  parseChart(
    buildChart(
      [
        buildTask({
          id: 'a',
          phaseId: 'plan',
          name: '=Kickoff',
          owner: 'Zoë ≈ team',
          notes: 'line one\nline two',
        }),
        buildTask({ id: 's', phaseId: 'build', name: 'Build work', durationDays: TWELVE_DAYS }),
        buildTask({
          id: 'b',
          phaseId: 'plan',
          name: '-Draft',
          durationDays: THREE_DAYS,
          dependsOn: ['a'],
          startNoEarlierThan: '2026-11-30',
        }),
        buildTask({ id: 's1', phaseId: 'build', parentId: 's', name: 'Frame', durationDays: THREE_DAYS, dependsOn: ['a'] }),
        buildTask({
          id: 'c',
          phaseId: 'plan',
          name: "'=Quoted",
          durationDays: TWO_DAYS,
          dependsOn: ['b', 'a'],
          startNoEarlierThan: '2026-12-10',
        }),
        buildTask({
          id: 's2',
          phaseId: 'build',
          parentId: 's',
          name: 'Roof',
          durationDays: FOUR_DAYS,
          dependsOn: ['s1'],
          startNoEarlierThan: '2026-11-10',
        }),
        buildTask({ id: 'm', phaseId: 'plan', name: 'Signed off', durationDays: 0, milestone: true, dependsOn: ['a'] }),
        buildTask({ id: 'z', phaseId: 'build', name: 'Handover point', durationDays: 0, dependsOn: ['s'] }),
        buildTask({
          id: 'd',
          phaseId: 'plan',
          name: 'Deposit',
          status: 'done',
          progressPercent: SIXTY_PERCENT,
          cost: '≈ AED 220',
          notes: '- call the bank',
        }),
      ],
      {
        id: 'chart-synthetic',
        title: 'Synthetic plan',
        projectStart: '2026-11-21',
        phases: [
          { id: 'plan', name: 'Plan', color: PHASE_PALETTE[0], gapRows: 0 },
          { id: 'build', name: 'Build', color: PHASE_PALETTE[1], gapRows: 0 },
          { id: 'later', name: 'Later', color: PHASE_PALETTE[TWO_DAYS], gapRows: 0 },
        ],
        linkBends: { b: { a: HALF_BEND }, c: { b: QUARTER_BEND } },
        ...overrides,
      },
    ),
  );

const planChart = (taskOverrides = {}, chartOverrides = {}) =>
  parseChart(
    buildChart(
      [
        buildTask({ id: 'A', phaseId: 'p1', name: 'A', ...taskOverrides.A }),
        buildTask({ id: 'B', phaseId: 'p1', name: 'B', durationDays: THREE_DAYS, dependsOn: ['A'], ...taskOverrides.B }),
        buildTask({ id: 'C', phaseId: 'p1', name: 'C', durationDays: TWO_DAYS, dependsOn: ['B'], ...taskOverrides.C }),
        buildTask({ id: 'D', phaseId: 'p2', name: 'D', durationDays: FOUR_DAYS, dependsOn: ['C'], ...taskOverrides.D }),
      ],
      {
        id: 'chart-plan',
        title: 'Launch',
        phases: [
          { id: 'p1', name: 'Plan', color: PHASE_PALETTE[0], gapRows: 0 },
          { id: 'p2', name: 'Build', color: PHASE_PALETTE[1], gapRows: 0 },
        ],
        ...chartOverrides,
      },
    ),
  );

const summaryChart = () =>
  parseChart(
    buildChart(
      [
        buildTask({ id: 'S', phaseId: 'p1', name: 'S', durationDays: TWELVE_DAYS }),
        buildTask({ id: 'S1', phaseId: 'p1', parentId: 'S', name: 'S1', durationDays: THREE_DAYS }),
        buildTask({
          id: 'S2',
          phaseId: 'p1',
          parentId: 'S',
          name: 'S2',
          durationDays: FOUR_DAYS,
          startNoEarlierThan: '2026-11-30',
        }),
        buildTask({ id: 'X', phaseId: 'p2', name: 'X' }),
      ],
      {
        id: 'chart-summary',
        phases: [
          { id: 'p1', name: 'Plan', color: PHASE_PALETTE[0], gapRows: 0 },
          { id: 'p2', name: 'Build', color: PHASE_PALETTE[1], gapRows: 0 },
        ],
      },
    ),
  );

const minimalQuoted = (cell, delimiter) =>
  cell.includes(delimiter) || cell.includes('"') || cell.includes('\n') ? `"${cell.replaceAll('"', '""')}"` : cell;

const dayFirstShort = (iso) => iso.replace(ISO_DATE, (_, year, month, day) => `${day}/${month}/${year.slice(YEAR_TAIL)}`);

const monthFirstLong = (iso) => iso.replace(ISO_DATE, (_, year, month, day) => `${month}/${day}/${year}`);

const spreadsheetSave = (text, rewriteDate) => {
  const sheet = sheetOf(text);
  for (const record of sheet.records) {
    for (const column of DATE_COLUMNS) record[column] = rewriteDate(record[column]);
  }
  return [sheet.header, ...sheet.records.map((record) => sheet.header.map((label) => record[label]))]
    .map((cells) => cells.map((cell) => minimalQuoted(cell.trim(), SEMICOLON)).join(SEMICOLON))
    .join('\n');
};

describe('planner CSV export', () => {
  test('the columns are in the agreed order', () => {
    assert.deepEqual(
      [...CSV_COLUMNS],
      [
        'Type',
        '#',
        'Name',
        'Group',
        'Parent #',
        'Owner',
        'Start',
        'Finish',
        'Days',
        'Depends on',
        'Not before',
        'Status',
        'Progress %',
        'Cost',
        'Notes',
        'Colour',
        'Space above',
        'Skip weekends',
        'ID',
        'Exported',
      ],
    );
  });

  test('the delimiter follows the decimal mark of the locale', () => {
    assert.equal(csvDelimiterFor('en-GB'), COMMA);
    assert.equal(csvDelimiterFor('de-DE'), SEMICOLON);
  });

  test('the file name follows the repository file, or else the title', () => {
    const chart = planChart();
    assert.equal(csvFilename(chart, { kind: 'repository', file: 'uae-house-admin.json' }), 'uae-house-admin.csv');
    assert.equal(csvFilename(chart, { kind: 'local' }), 'launch.csv');
  });

  test('rows are the project, then each group with its tasks in outline order', () => {
    const text = exported(syntheticChart());
    assert.ok(text.startsWith(CSV_BOM));
    const { header, records } = sheetOf(text);
    assert.deepEqual(header, [...CSV_COLUMNS]);
    assert.deepEqual(
      records.map((record) => [record.Type, record['#'], record.ID]),
      [
        ['Project', '', 'chart-synthetic'],
        ['Group', '', 'plan'],
        ['Task', '1', 'a'],
        ['Task', '2', 'b'],
        ['Task', '3', 'c'],
        ['Milestone', '4', 'm'],
        ['Task', '5', 'd'],
        ['Group', '', 'build'],
        ['Task', '6', 's'],
        ['Task', '7', 's1'],
        ['Task', '8', 's2'],
        ['Task', '9', 'z'],
        ['Group', '', 'later'],
      ],
    );
  });

  test('cells carry computed dates, stored pins, guarded text and the exported values', () => {
    const { records } = sheetOf(exported(syntheticChart()));
    const byId = Object.fromEntries(records.map((record) => [record.ID, record]));
    assert.deepEqual(
      [byId['chart-synthetic'].Start, byId['chart-synthetic']['Skip weekends'], byId['chart-synthetic'].Exported],
      ['2026-11-21', 'Yes', `revision:${REVISION}`],
    );
    assert.deepEqual([byId.a.Name, byId.b.Name, byId.c.Name], ["'=Kickoff", "'-Draft", "''=Quoted"]);
    assert.deepEqual([byId.a.Start, byId.a.Finish, byId.a.Days], ['2026-11-23', '2026-11-27', '5']);
    assert.deepEqual([byId.m.Start, byId.m.Finish, byId.m.Days], ['2026-11-30', '2026-11-30', '0']);
    assert.deepEqual([byId.c['Depends on'], byId.c['Not before'], byId.c.Group], ['2; 1', '2026-12-10', 'Plan']);
    assert.deepEqual([byId.s.Days, byId.s1['Parent #'], byId.s.Exported], ['7', '6', '2026-11-30|2026-12-08|7']);
    assert.deepEqual([byId.d.Status, byId.d['Progress %'], byId.d.Notes], ['Done', '60', "'- call the bank"]);
    assert.deepEqual([byId.plan.Colour, byId.later.Start, byId.later.Exported], [PHASE_PALETTE[0], '', '']);
  });

  test('an unknown delimiter or a missing revision is refused', () => {
    assert.throws(() => exportChartCsv(planChart(), { delimiter: '|', revision: REVISION }), RangeError);
    assert.throws(() => exportChartCsv(planChart(), { delimiter: COMMA, revision: '' }), TypeError);
  });
});

describe('planner CSV untouched round trip', () => {
  test('every repository project comes back byte-identical', async () => {
    const charts = repositoryCharts();
    assert.ok(charts.length > 0);
    for (const { file, chart } of charts) {
      const revision = await chartRevision(chart);
      for (const delimiter of [COMMA, SEMICOLON]) {
        const text = exportChartCsv(chart, { delimiter, revision });
        const result = importChartCsv({
          text,
          baseline: chart,
          baselineRevision: revision,
          locale: 'en-GB',
          filename: file,
          removeMissing: null,
          newId: idMaker(),
          today: TODAY,
        });
        assertUntouched(result, chart);
        assert.equal(result.summary.revisionMatches, true, file);
        assert.equal(result.summary.baselineMatched, true, file);
      }
    }
  });

  test('a chart with pins, a summary, zero-day tasks, bends and guarded text comes back byte-identical', () => {
    const chart = syntheticChart();
    assertUntouched(imported(exported(chart), chart), chart);
    assertUntouched(imported(exported(chart, SEMICOLON), chart), chart);
  });

  test('the same chart with weekends worked comes back byte-identical', () => {
    const chart = syntheticChart({ skipWeekends: false });
    assertUntouched(imported(exported(chart), chart), chart);
  });

  test('a file from another revision with no edits changes nothing', () => {
    const chart = syntheticChart();
    const result = imported(exported(chart), chart, { baselineRevision: OTHER_REVISION });
    assert.equal(result.summary.revisionMatches, false);
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, []);
  });

  test('with no copy of the chart only bends, the unused summary length and interleaved array order differ', async () => {
    const chart = syntheticChart();
    const result = imported(exported(chart), null);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.warnings, []);
    assert.equal(result.summary.baselineMatched, false);
    assert.equal(result.summary.unchanged, false);
    const outlineIds = ['a', 'b', 'c', 'm', 'd', 's', 's1', 's2', 'z'];
    const expected = {
      ...chart,
      linkBends: {},
      tasks: outlineIds
        .map((id) => chart.tasks.find((task) => task.id === id))
        .map((task) => (task.id === 's' ? { ...task, durationDays: DEFAULT_DURATION } : task)),
    };
    assert.equal(serializeChart(result.chart), serializeChart(expected));
    for (const { chart: project } of repositoryCharts()) {
      const text = exportChartCsv(project, { delimiter: COMMA, revision: await chartRevision(project) });
      const rowOrder = sheetOf(text).records.map((record) => record.ID);
      const outlined = rowOrder.map((id) => project.tasks.find((task) => task.id === id)).filter(Boolean);
      assert.equal(serializeChart(imported(text, null).chart), serializeChart({ ...project, tasks: outlined, linkBends: {} }));
    }
  });
});

describe('planner CSV after a spreadsheet save', () => {
  const rewrites = Object.freeze([
    { label: 'DD/MM/YY', rewrite: dayFirstShort, order: DATE_ORDERS.dayFirst },
    { label: 'MM/DD/YYYY', rewrite: monthFirstLong, order: DATE_ORDERS.monthFirst },
  ]);

  for (const { label, rewrite, order } of rewrites) {
    test(`dates as ${label}, no quotes, semicolons and LF endings change nothing`, async () => {
      const charts = [
        ...repositoryCharts().map((entry) => entry.chart),
        syntheticChart(),
        syntheticChart({ skipWeekends: false }),
      ];
      for (const chart of charts) {
        const revision = await chartRevision(chart);
        const saved = spreadsheetSave(exportChartCsv(chart, { delimiter: COMMA, revision }), rewrite);
        assert.ok(!saved.includes('\r'));
        const result = imported(saved, chart, { baselineRevision: revision });
        assertUntouched(result, chart);
        assert.equal(result.summary.dateOrder, order);
        assert.equal(result.summary.dateOrderGuessed, false);
      }
    });
  }

  test('ambiguous dates are settled by the exported values', () => {
    const chart = planChart({}, { projectStart: '2026-03-02' });
    const saved = spreadsheetSave(exported(chart), monthFirstLong);
    const result = imported(saved, chart, { locale: 'en-GB' });
    assertUntouched(result, chart);
    assert.equal(result.summary.dateOrder, DATE_ORDERS.monthFirst);
  });

  test('characters lost to a Windows-1252 save count as unchanged', () => {
    const chart = syntheticChart();
    const result = imported(exported(chart).replaceAll('≈', '?'), chart);
    assertUntouched(result, chart);
  });

  test('a spreadsheet error value keeps the stored value and says so', () => {
    const chart = planChart({ A: { notes: '-10% scope' } });
    const result = reimport(chart, (sheet) => {
      named(sheet, 'A').Notes = '#NAME?';
    });
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, ['Row 4, Notes: #NAME? is a spreadsheet error. The value was kept.']);
  });

  test('text a spreadsheet rewrites into a number or date is kept', () => {
    const chart = planChart({ A: { cost: '1/2', owner: '007' }, B: { cost: '500' } });
    const result = reimport(chart, (sheet) => {
      named(sheet, 'A').Cost = '2-Jan';
      named(sheet, 'A').Owner = '7';
      named(sheet, 'B').Cost = '600';
    });
    assert.deepEqual(result.warnings, [
      'Row 4, Owner: "007" can be rewritten by a spreadsheet, so "7" was not read. Change it in the app.',
      'Row 4, Cost: "1/2" can be rewritten by a spreadsheet, so "2-Jan" was not read. Change it in the app.',
    ]);
    assert.deepEqual([taskOf(result, 'A').cost, taskOf(result, 'A').owner, taskOf(result, 'B').cost], ['1/2', '007', '600']);
    assert.deepEqual(result.summary.changed, ['B']);
  });

  test('a separator line and a table name above the header are skipped', () => {
    const chart = planChart();
    const body = exported(chart, SEMICOLON).slice(CSV_BOM.length);
    const result = imported(`sep=;\r\nSheet 1\r\n${body}`, chart);
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, ['Row 2 is above the header and was ignored.']);
  });
});

describe('planner CSV edits made in a spreadsheet', () => {
  test('sorted rows keep every task in its group and in its old order', () => {
    const chart = syntheticChart();
    const result = reimport(chart, (sheet) => {
      sheet.records.sort((left, right) => right.Name.localeCompare(left.Name));
    });
    assert.deepEqual(result.errors, []);
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, ['The rows are not in outline order. Task and group order was kept as it was.']);
  });

  test('an inserted row becomes a new task where it was put', () => {
    const chart = planChart();
    const result = reimport(chart, (sheet) => {
      const at = sheet.records.indexOf(named(sheet, 'A')) + 1;
      sheet.records.splice(at, 0, { Name: 'New', Group: 'Plan', Days: '2', 'Depends on': '1' });
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.summary.added, ['New']);
    assert.deepEqual(result.chart.tasks.map((task) => task.id), ['A', 'task-new-1', 'B', 'C', 'D']);
    assert.deepEqual(
      [taskOf(result, 'task-new-1').phaseId, taskOf(result, 'task-new-1').durationDays, taskOf(result, 'task-new-1').dependsOn],
      ['p1', TWO_DAYS, ['A']],
    );
    assert.deepEqual(result.summary.changed, []);
  });

  test('an inserted row with no group takes the group of the row above', () => {
    const result = reimport(planChart(), (sheet) => {
      sheet.records.push({ Name: 'Extra' });
    });
    assert.equal(result.chart.tasks.at(-1).phaseId, 'p2');
    assert.deepEqual(result.warnings, ['Row 9 "Extra" has no group. It was placed in "Build", like the row above.']);
  });

  test('a copied row is added as a new task and the first row keeps the ID and #', () => {
    const result = reimport(planChart(), (sheet) => {
      const at = sheet.records.indexOf(named(sheet, 'B')) + 1;
      sheet.records.splice(at, 0, { ...named(sheet, 'B') });
    });
    assert.deepEqual(result.warnings, ["Row 6 repeats row 5's ID and was added as a new task."]);
    assert.deepEqual(result.summary.added, ['B']);
    assert.deepEqual(result.chart.tasks.map((task) => task.id), ['A', 'B', 'task-new-1', 'C', 'D']);
    assert.deepEqual(taskOf(result, 'C').dependsOn, ['B']);
    assert.deepEqual(taskOf(result, 'task-new-1').dependsOn, ['A']);
  });

  test('deleted rows are removed when the revision matches', () => {
    const chart = planChart();
    const result = reimport(chart, (sheet) => {
      sheet.records.splice(sheet.records.indexOf(named(sheet, 'C')), 1);
    });
    assert.deepEqual(result.summary.removed, ['C']);
    assert.deepEqual(result.summary.missing, ['C']);
    assert.deepEqual(result.chart.tasks.map((task) => task.id), ['A', 'B', 'D']);
    assert.deepEqual(taskOf(result, 'D').dependsOn, []);
    assert.deepEqual(result.warnings, ['Row 7 "D": link to #3 removed, that task is not in the file.']);
    assert.equal(result.summary.moved, 1);
  });

  test('deleted rows are kept when the revision does not match, unless removal is asked for', () => {
    const chart = planChart();
    const dropC = (sheet) => {
      sheet.records.splice(sheet.records.indexOf(named(sheet, 'C')), 1);
    };
    const kept = reimport(chart, dropC, { baselineRevision: OTHER_REVISION });
    assert.deepEqual([kept.summary.removed, kept.summary.missing], [[], ['C']]);
    assert.equal(kept.summary.unchanged, true);
    assert.deepEqual(kept.warnings, []);
    const removed = reimport(chart, dropC, { baselineRevision: OTHER_REVISION, removeMissing: true });
    assert.deepEqual(removed.summary.removed, ['C']);
    assert.equal(taskOf(removed, 'C'), undefined);
    const held = reimport(chart, dropC, { removeMissing: false });
    assert.equal(held.summary.unchanged, true);
  });

  test('a deleted parent leaves its subtasks at the top level', () => {
    const result = reimport(summaryChart(), (sheet) => {
      sheet.records.splice(sheet.records.indexOf(named(sheet, 'S')), 1);
    });
    assert.deepEqual(result.summary.removed, ['S']);
    assert.deepEqual([taskOf(result, 'S1').parentId, taskOf(result, 'S2').parentId], [null, null]);
    assert.deepEqual(result.warnings, [
      'Row 4: no task #1. "S1" was placed at the top level.',
      'Row 5: no task #1. "S2" was placed at the top level.',
    ]);
  });

  test('a deleted column leaves that field alone', () => {
    const chart = planChart({ A: { owner: 'Nick' } });
    const result = reimport(chart, (sheet) => {
      sheet.header.splice(sheet.header.indexOf('Owner'), 1);
    });
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, ['Column Owner is not in the file. It was left unchanged.']);
  });

  test('an unknown column is ignored with a notice', () => {
    const result = reimport(planChart(), (sheet) => {
      sheet.header.push('Risk');
    });
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, ['Column "Risk" is not known and was ignored.']);
  });

  test('a blank cell clears text and links, and leaves status, progress and length alone', () => {
    const chart = planChart({
      A: { owner: 'Nick', cost: '500', notes: 'note', status: 'blocked', progressPercent: FIFTY_PERCENT },
      B: { startNoEarlierThan: '2026-12-01' },
    });
    const result = reimport(chart, (sheet) => {
      Object.assign(named(sheet, 'A'), { Owner: '', Cost: '', Notes: '', Status: '', 'Progress %': '', Days: '', Start: '', Finish: '', Type: '' });
      Object.assign(named(sheet, 'B'), { 'Depends on': '', 'Not before': '' });
    });
    assert.deepEqual(result.errors, []);
    const a = taskOf(result, 'A');
    assert.deepEqual([a.owner, a.cost, a.notes, a.status, a.progressPercent, a.durationDays], ['', '', '', 'blocked', FIFTY_PERCENT, ONE_WEEK]);
    assert.deepEqual([taskOf(result, 'B').dependsOn, taskOf(result, 'B').startNoEarlierThan], [[], null]);
    assert.deepEqual(result.summary.changed, ['A', 'B']);
  });

  test('a group renamed on its Group row keeps its tasks', () => {
    const chart = planChart();
    const result = reimport(chart, (sheet) => {
      named(sheet, 'Plan').Name = 'Planning';
    });
    assert.deepEqual(result.chart.phases.map((phase) => [phase.id, phase.name]), [['p1', 'Planning'], ['p2', 'Build']]);
    assert.deepEqual(result.chart.tasks, chart.tasks);
    assert.deepEqual(result.warnings, []);
  });

  test('a new group name on one task row makes a group with the next colour', () => {
    const result = reimport(planChart(), (sheet) => {
      named(sheet, 'C').Group = 'Ops';
    });
    assert.deepEqual(result.chart.phases, [
      { id: 'p1', name: 'Plan', color: PHASE_PALETTE[0], gapRows: 0 },
      { id: 'phase-new-1', name: 'Ops', color: PHASE_PALETTE[TWO_DAYS], gapRows: 0 },
      { id: 'p2', name: 'Build', color: PHASE_PALETTE[1], gapRows: 0 },
    ]);
    assert.equal(taskOf(result, 'C').phaseId, 'phase-new-1');
    assert.deepEqual(result.summary.changed, ['C']);
  });

  test('a group renamed by fill-down on every task is a rename, not a new group', () => {
    const chart = planChart();
    const result = reimport(chart, (sheet) => {
      for (const record of sheet.records.filter((candidate) => candidate.Group === 'Plan')) record.Group = 'UX';
    });
    assert.deepEqual(result.chart.phases.map((phase) => [phase.id, phase.name]), [['p1', 'UX'], ['p2', 'Build']]);
    assert.deepEqual(result.chart.tasks, chart.tasks);
    assert.deepEqual(result.warnings, ['Group "Plan" was renamed "UX", because every task in it now names "UX".']);
  });

  test('group names match whatever their case and spacing', () => {
    const chart = planChart();
    const result = reimport(chart, (sheet) => {
      named(sheet, 'A').Group = '  PLAN ';
      named(sheet, 'D').Group = 'plan';
    });
    assert.deepEqual(result.chart.phases, chart.phases);
    assert.equal(taskOf(result, 'D').phaseId, 'p1');
    assert.deepEqual(result.summary.changed, ['D']);
  });

  test('a baseline group that nothing names is removed and reported', () => {
    const chart = syntheticChart();
    const result = reimport(chart, (sheet) => {
      sheet.records.splice(sheet.records.indexOf(named(sheet, 'Later')), 1);
    });
    assert.deepEqual(result.summary.removedGroups, ['Later']);
    assert.deepEqual(result.chart.phases.map((phase) => phase.id), ['plan', 'build']);
  });

  test('a mistyped Type is an error, and a blank Type on a known group row is still a group', () => {
    const chart = planChart();
    const mistyped = reimport(chart, (sheet) => {
      named(sheet, 'A').Type = 'Phase';
    });
    assert.equal(mistyped.chart, null);
    assert.deepEqual(mistyped.errors, ['Row 4, Type: "Phase" is not Project, Group, Task or Milestone.']);
    const blank = reimport(chart, (sheet) => {
      named(sheet, 'Plan').Type = '';
      named(sheet, 'Build').Type = 'grp';
      named(sheet, 'A').Type = ' task ';
    });
    assert.equal(blank.summary.unchanged, true);
  });

  test('dependencies can be typed as names, numbers or IDs', () => {
    const result = reimport(planChart(), (sheet) => {
      named(sheet, 'D')['Depends on'] = 'a; B\nC';
      named(sheet, 'C')['Depends on'] = '2,1';
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(taskOf(result, 'D').dependsOn, ['A', 'B', 'C']);
    assert.deepEqual(taskOf(result, 'C').dependsOn, ['B', 'A']);
  });

  test('a dependency list in a new order keeps the stored order', () => {
    const chart = syntheticChart();
    const result = reimport(chart, (sheet) => {
      sheet.records.find((record) => record.ID === 'c')['Depends on'] = '1; 2';
    });
    assert.equal(result.summary.unchanged, true);
  });

  test('a later Start pins the task to the snapped date', () => {
    const result = reimport(planChart(), (sheet) => {
      named(sheet, 'B').Start = '2026-11-28';
    });
    assert.equal(taskOf(result, 'B').startNoEarlierThan, '2026-11-30');
    assert.deepEqual(result.summary.changed, ['B']);
    assert.equal(result.summary.moved, THREE_DAYS);
    assert.equal(result.summary.finish, '2026-12-10');
    assert.deepEqual(result.warnings, []);
  });

  test('a Start equal to where the task lands anyway makes no pin', () => {
    const result = reimport(planChart(), (sheet) => {
      named(sheet, 'A').Days = '10';
      named(sheet, 'B').Start = '2026-11-30';
    });
    assert.equal(taskOf(result, 'A').durationDays, TEN_DAYS);
    assert.equal(taskOf(result, 'B').startNoEarlierThan, null);
    assert.deepEqual(result.summary.changed, ['A']);
    assert.deepEqual(result.warnings, []);
  });

  test('a Start equal to the natural start removes an existing pin', () => {
    const chart = planChart({ B: { startNoEarlierThan: '2026-12-01' } });
    const result = reimport(chart, (sheet) => {
      named(sheet, 'B').Start = '2026-11-23';
    });
    assert.equal(taskOf(result, 'B').startNoEarlierThan, null);
  });

  test('a Start earlier than the links allow makes no pin and says why', () => {
    const chart = planChart();
    const result = reimport(chart, (sheet) => {
      named(sheet, 'B').Start = '2026-11-18';
      named(sheet, 'A').Start = '2026-11-10';
    });
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, [
      'Row 4 "A": Start 10 Nov 2026 is before the project start. It stays on 16 Nov 2026. Change the Project row\'s Start to move the whole plan.',
      'Row 5 "B": Start 18 Nov 2026 is earlier than its links allow. It stays on 23 Nov 2026. Shorten or unlink #1 "A" to move it.',
    ]);
  });

  test('an unchanged successor is not pinned when its predecessor grows', () => {
    const result = reimport(planChart(), (sheet) => {
      named(sheet, 'A').Days = '10';
    });
    assert.deepEqual(result.chart.tasks.map((task) => task.startNoEarlierThan), [null, null, null, null]);
    assert.deepEqual(result.summary.changed, ['A']);
    assert.equal(result.summary.moved, FOUR_DAYS);
  });

  test('a changed Finish sets the length from the Start and Finish cells', () => {
    const result = reimport(planChart(), (sheet) => {
      named(sheet, 'B').Finish = '2026-11-27';
    });
    assert.equal(taskOf(result, 'B').durationDays, ONE_WEEK);
    assert.equal(taskOf(result, 'B').startNoEarlierThan, null);
  });

  test('a Finish counts weekends when the file says weekends are worked', () => {
    const chart = planChart();
    const result = reimport(chart, (sheet) => {
      named(sheet, 'Launch')['Skip weekends'] = 'No';
      named(sheet, 'A').Finish = '2026-11-22';
    });
    assert.equal(result.chart.skipWeekends, false);
    assert.equal(taskOf(result, 'A').durationDays, SEVEN_DAYS);
  });

  test('a Finish before the Start is ignored, and a range with no workday becomes one day', () => {
    const before = reimport(planChart(), (sheet) => {
      named(sheet, 'B').Finish = '2026-11-20';
    });
    assert.equal(before.summary.unchanged, true);
    assert.deepEqual(before.warnings, ['Row 5 "B": Finish 20 Nov 2026 is before Start 23 Nov 2026. Finish was ignored.']);
    const empty = reimport(planChart(), (sheet) => {
      named(sheet, 'A').Start = '2026-11-21';
      named(sheet, 'A').Finish = '2026-11-22';
    });
    assert.equal(taskOf(empty, 'A').durationDays, 1);
    assert.equal(taskOf(empty, 'A').startNoEarlierThan, '2026-11-23');
    assert.deepEqual(empty.warnings, ['Row 4 "A": 21 Nov 2026 to 22 Nov 2026 has no working day. Its length was set to 1 day.']);
  });

  test('Days wins over Finish and says so when they disagree', () => {
    const result = reimport(planChart(), (sheet) => {
      named(sheet, 'B').Days = '7';
      named(sheet, 'B').Finish = '2026-11-27';
    });
    assert.equal(taskOf(result, 'B').durationDays, SEVEN_DAYS);
    assert.deepEqual(result.warnings, ['Row 5 "B": Days and Finish disagree. Days was used.']);
  });

  test('Days 0 makes a milestone and Days above 0 clears one', () => {
    const chart = planChart({ C: { durationDays: 0, milestone: true } });
    const result = reimport(chart, (sheet) => {
      named(sheet, 'B').Days = '0';
      named(sheet, 'C').Days = '7';
    });
    assert.deepEqual([taskOf(result, 'B').milestone, taskOf(result, 'B').durationDays], [true, 0]);
    assert.deepEqual([taskOf(result, 'C').milestone, taskOf(result, 'C').durationDays], [false, SEVEN_DAYS]);
  });

  test('a changed Type wins over Days', () => {
    const chart = planChart({ C: { durationDays: 0, milestone: true } });
    const result = reimport(chart, (sheet) => {
      named(sheet, 'B').Type = 'milestone';
      named(sheet, 'B').Days = '4';
      named(sheet, 'C').Type = 'Task';
      named(sheet, 'A').Type = 'Milestone';
    });
    assert.deepEqual([taskOf(result, 'A').milestone, taskOf(result, 'A').durationDays], [true, 0]);
    assert.deepEqual([taskOf(result, 'B').milestone, taskOf(result, 'B').durationDays], [true, 0]);
    assert.deepEqual([taskOf(result, 'C').milestone, taskOf(result, 'C').durationDays], [false, DEFAULT_DURATION]);
    assert.deepEqual(result.warnings, ['Row 5 "B": Type says Milestone and Days says 4. Type was used.']);
  });

  test('a milestone whose Finish changed is told it has no length', () => {
    const chart = planChart({ C: { durationDays: 0, milestone: true } });
    const result = reimport(chart, (sheet) => {
      named(sheet, 'C').Finish = '2026-11-30';
    });
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, ['Row 6 "C" is a milestone and has no length. Finish was ignored. Change Start to move it.']);
  });

  test('summary Finish and Days are never imported', () => {
    const chart = summaryChart();
    const result = reimport(chart, (sheet) => {
      named(sheet, 'S').Finish = '2026-12-15';
      named(sheet, 'S').Days = '22';
    });
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, ['Row 4 "S" is a summary. Its Finish and Days come from its subtasks, so the change was ignored.']);
  });

  test('a later Start on a summary is a floor for its subtasks', () => {
    const result = reimport(summaryChart(), (sheet) => {
      named(sheet, 'S').Start = '2026-11-23';
    });
    assert.equal(taskOf(result, 'S').startNoEarlierThan, '2026-11-23');
    assert.deepEqual(result.warnings, ['Row 4 "S" now starts no earlier than 23 Nov 2026. 1 of 2 subtasks moved.']);
    assert.equal(result.summary.moved, TWO_DAYS);
  });

  test('an earlier Start on a summary does nothing and says so', () => {
    const result = reimport(summaryChart(), (sheet) => {
      named(sheet, 'S').Start = '2026-11-09';
    });
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, ['Row 4 "S": Start 9 Nov 2026 is earlier than its subtasks allow. It stays on 16 Nov 2026.']);
  });

  test('group and project dates are computed and never imported', () => {
    const result = reimport(planChart(), (sheet) => {
      named(sheet, 'Plan').Start = '2026-12-01';
      named(sheet, 'Launch').Finish = '2027-01-01';
    });
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, [
      "Row 2: the project's Finish and Days come from its tasks, so the change was ignored.",
      'Row 3 "Plan" is a group. Its dates come from its tasks, so the change was ignored.',
    ]);
  });

  test('the Project row sets the title, the start and the weekend rule', () => {
    const result = reimport(planChart(), (sheet) => {
      Object.assign(named(sheet, 'Launch'), { Name: 'Relaunch', Start: '2026-11-23', 'Skip weekends': 'no' });
    });
    assert.deepEqual([result.chart.title, result.chart.projectStart, result.chart.skipWeekends], ['Relaunch', '2026-11-23', false]);
    assert.deepEqual(result.summary.changed, []);
    assert.equal(result.summary.moved, FOUR_DAYS);
  });

  test('a changed Not before is the pin, and it wins over a changed Start', () => {
    const chart = planChart({ B: { startNoEarlierThan: '2026-12-01' } });
    const pinned = reimport(chart, (sheet) => {
      named(sheet, 'B')['Not before'] = '2026-12-07';
      named(sheet, 'C')['Not before'] = '2026-11-02';
    });
    assert.deepEqual([taskOf(pinned, 'B').startNoEarlierThan, taskOf(pinned, 'C').startNoEarlierThan], ['2026-12-07', '2026-11-02']);
    assert.deepEqual(pinned.warnings, []);
    const both = reimport(chart, (sheet) => {
      named(sheet, 'B')['Not before'] = '2026-12-07';
      named(sheet, 'B').Start = '2026-12-14';
    });
    assert.equal(taskOf(both, 'B').startNoEarlierThan, '2026-12-07');
    assert.deepEqual(both.warnings, ['Row 5 "B": Not before and Start both changed. Not before was used.']);
  });

  test('a stale file reverts no length and makes no pin', () => {
    const exportedChart = planChart();
    const current = planChart({ A: { durationDays: TEN_DAYS, owner: 'App edit' } });
    const sheet = sheetOf(exported(exportedChart));
    named(sheet, 'B').Owner = 'Lara';
    const result = imported(textOf(sheet), current, { baselineRevision: OTHER_REVISION });
    assert.equal(result.summary.revisionMatches, false);
    assert.equal(taskOf(result, 'A').durationDays, TEN_DAYS);
    assert.deepEqual(result.chart.tasks.map((task) => task.startNoEarlierThan), [null, null, null, null]);
    assert.equal(taskOf(result, 'B').owner, 'Lara');
    assert.deepEqual(result.summary.changed, ['A', 'B']);
    assert.equal(taskOf(result, 'A').owner, '');
  });

  test('a row with no Exported value reads dates only when the revision matches', () => {
    const chart = planChart();
    const edit = (sheet) => {
      named(sheet, 'B').Exported = '';
      named(sheet, 'B').Start = '2026-11-30';
      named(sheet, 'B').Days = '4';
    };
    const matching = reimport(chart, edit);
    assert.deepEqual([taskOf(matching, 'B').startNoEarlierThan, taskOf(matching, 'B').durationDays], ['2026-11-30', FOUR_DAYS]);
    const stale = reimport(chart, edit, { baselineRevision: OTHER_REVISION });
    assert.deepEqual([taskOf(stale, 'B').startNoEarlierThan, taskOf(stale, 'B').durationDays], [null, FOUR_DAYS]);
    assert.deepEqual(stale.warnings, [
      'Some rows have no Exported value and the file is from another version of this chart, so their Start and Finish were not read.',
    ]);
  });

  test('Done forces 100 only when the status changed and the progress did not', () => {
    const chart = planChart({ A: { status: 'done', progressPercent: SIXTY_PERCENT } });
    const result = reimport(chart, (sheet) => {
      named(sheet, 'B').Status = 'done';
      named(sheet, 'C').Status = 'DONE';
      named(sheet, 'C')['Progress %'] = '50%';
      named(sheet, 'D').Status = 'in-progress';
    });
    assert.deepEqual(
      ['A', 'B', 'C', 'D'].map((id) => [taskOf(result, id).status, taskOf(result, id).progressPercent]),
      [
        ['done', SIXTY_PERCENT],
        ['done', PROGRESS_MAX],
        ['done', FIFTY_PERCENT],
        ['in-progress', 0],
      ],
    );
  });

  test('no Project row updates the open chart and says so', () => {
    const chart = planChart();
    const result = reimport(chart, (sheet) => {
      sheet.records.shift();
      named(sheet, 'A').Owner = 'Nick';
    });
    assert.deepEqual(result.warnings, ['No Project row. Updating the open chart.']);
    assert.equal(result.summary.baselineMatched, true);
    assert.equal(result.summary.revisionMatches, false);
    assert.deepEqual(result.summary.changed, ['A']);
  });

  test('a Project row for another chart builds a new chart and keeps the typed IDs', () => {
    const chart = planChart();
    const other = planChart({}, { id: 'chart-other' });
    const result = imported(exported(chart), other);
    assert.equal(result.summary.baselineMatched, false);
    assert.equal(serializeChart(result.chart), serializeChart(chart));
  });
});

describe('planner CSV repairs', () => {
  const nestedChart = () =>
    parseChart(
      buildChart(
        [
          buildTask({ id: 'P', phaseId: 'p1', name: 'P' }),
          buildTask({ id: 'K', phaseId: 'p1', parentId: 'P', name: 'K', durationDays: THREE_DAYS }),
          buildTask({ id: 'X', phaseId: 'p2', name: 'X', durationDays: TWO_DAYS }),
          buildTask({ id: 'Y', phaseId: 'p2', name: 'Y', durationDays: TWO_DAYS }),
        ],
        {
          phases: [
            { id: 'p1', name: 'Plan', color: PHASE_PALETTE[0], gapRows: 0 },
            { id: 'p2', name: 'Build', color: PHASE_PALETTE[1], gapRows: 0 },
          ],
        },
      ),
    );

  test('a milestone with subtasks stays a summary', () => {
    const result = reimport(nestedChart(), (sheet) => {
      named(sheet, 'P').Type = 'Milestone';
    });
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, ['Row 4 "P" has subtasks, so it is a summary and not a milestone.']);
    const nested = reimport(planChart({ A: { durationDays: 0, milestone: true } }), (sheet) => {
      named(sheet, 'C')['Parent #'] = '1';
      named(sheet, 'C')['Depends on'] = '';
      named(sheet, 'B')['Depends on'] = '';
    });
    assert.deepEqual(nested.errors, []);
    assert.deepEqual([taskOf(nested, 'A').milestone, taskOf(nested, 'A').durationDays], [false, DEFAULT_DURATION]);
    assert.ok(nested.warnings.includes('Row 4 "A" has subtasks, so it is a summary and not a milestone.'));
  });

  test('a subtask moved to another group leaves its parent', () => {
    const result = reimport(nestedChart(), (sheet) => {
      named(sheet, 'K').Group = 'Build';
    });
    assert.deepEqual([taskOf(result, 'K').parentId, taskOf(result, 'K').phaseId], [null, 'p2']);
    assert.deepEqual(result.warnings, ['Row 5 "K" moved to Build and no longer sits under "P".']);
  });

  test('a task given a parent in another group follows the parent', () => {
    const moved = reimport(nestedChart(), (sheet) => {
      named(sheet, 'X')['Parent #'] = '1';
    });
    assert.deepEqual([taskOf(moved, 'X').parentId, taskOf(moved, 'X').phaseId], ['P', 'p1']);
    assert.ok(moved.warnings.includes('Row 7 "X" now sits under "P", so it moved to Plan.'));
    const stays = reimport(nestedChart(), (sheet) => {
      named(sheet, 'X')['Parent #'] = '1';
      named(sheet, 'X').Group = 'Other';
    });
    assert.deepEqual([taskOf(stays, 'X').parentId, taskOf(stays, 'X').phaseId], ['P', 'p1']);
    assert.ok(stays.warnings.includes('Row 7 "X" sits under "P", so it stays in Plan.'));
    assert.deepEqual(stays.chart.phases.map((phase) => phase.id), ['p1', 'p2']);
  });

  test('a parent that is the task itself or a loop is an error', () => {
    const own = reimport(nestedChart(), (sheet) => {
      named(sheet, 'X')['Parent #'] = '3';
    });
    assert.deepEqual(own.errors, ['Row 7 "X" is its own parent.']);
    assert.equal(own.chart, null);
    const loop = reimport(nestedChart(), (sheet) => {
      named(sheet, 'P')['Parent #'] = '2';
    });
    assert.deepEqual(loop.errors, ["Rows 4 and 5 are each other's parent."]);
  });

  test('a Parent # that is not in the file puts the task at the top level', () => {
    const result = reimport(nestedChart(), (sheet) => {
      named(sheet, 'K')['Parent #'] = '12';
    });
    assert.equal(taskOf(result, 'K').parentId, null);
    assert.deepEqual(result.warnings, ['Row 5: no task #12. "K" was placed at the top level.']);
  });

  test('a link to an ancestor, to itself or to a missing task is dropped', () => {
    const result = reimport(nestedChart(), (sheet) => {
      named(sheet, 'K')['Depends on'] = '1';
      named(sheet, 'X')['Depends on'] = '3; 2; 2; 9';
    });
    assert.deepEqual([taskOf(result, 'K').dependsOn, taskOf(result, 'X').dependsOn], [[], ['K']]);
    assert.deepEqual(result.warnings, [
      'Row 7 "X": link to #9 removed, that task is not in the file.',
      'Row 5 "K": link to #1 "P" removed. A task cannot depend on its own summary or subtask.',
      'Row 7: a task cannot depend on itself.',
    ]);
  });

  test('a removed link takes its bend with it', () => {
    const chart = planChart({}, { linkBends: { B: { A: HALF_BEND }, C: { B: QUARTER_BEND } } });
    const result = reimport(chart, (sheet) => {
      named(sheet, 'B')['Depends on'] = '';
    });
    assert.deepEqual(result.chart.linkBends, { C: { B: QUARTER_BEND } });
  });

  test('a bad colour keeps the stored colour', () => {
    const result = reimport(planChart(), (sheet) => {
      named(sheet, 'Plan').Colour = 'blue';
      named(sheet, 'Build').Colour = '#ABCDEF';
    });
    assert.deepEqual(result.chart.phases.map((phase) => phase.color), [PHASE_PALETTE[0], '#abcdef']);
    assert.deepEqual(result.warnings, ['Row 3, Colour: "blue" is not a colour like #3a6ff7. The colour was kept.']);
  });

  test('an empty title is kept as it was', () => {
    const result = reimport(planChart(), (sheet) => {
      named(sheet, 'Launch').Name = '';
    });
    assert.equal(result.summary.unchanged, true);
    assert.deepEqual(result.warnings, ['Row 2: the title is empty. The title was kept.']);
  });
});

describe('planner CSV errors', () => {
  const errorsOf = (mutate, chart = planChart()) => {
    const result = reimport(chart, mutate);
    assert.equal(result.chart, null);
    assert.equal(result.summary, null);
    return result.errors;
  };

  test('links that loop name one loop', () => {
    const errors = errorsOf((sheet) => {
      named(sheet, 'A')['Depends on'] = '3';
    });
    assert.deepEqual(errors, ['These links loop: #1 A, #3 C, #2 B, #1 A. Remove one of them.']);
  });

  test('Days must be a whole number within the limit', () => {
    assert.deepEqual(
      errorsOf((sheet) => {
        named(sheet, 'A').Days = String(OVER_LIMIT);
        named(sheet, 'B').Days = '2.5';
        named(sheet, 'C').Days = '-1';
      }),
      [
        `Row 4, Days: ${OVER_LIMIT} is over the limit of ${MAX_DURATION}.`,
        'Row 5, Days: "2.5" is not a whole number.',
        'Row 6, Days: "-1" is not a whole number.',
      ],
    );
  });

  test('a Finish that would make a task too long is an error', () => {
    assert.deepEqual(
      errorsOf((sheet) => {
        named(sheet, 'B').Finish = '2062-03-10';
      }),
      ['Row 5, Finish: 10 Mar 2062 would make this task 9210 workdays long. Check the year.'],
    );
  });

  test('Progress must be a whole number from 0 to 100', () => {
    assert.deepEqual(
      errorsOf((sheet) => {
        named(sheet, 'A')['Progress %'] = String(OVER_PROGRESS);
        named(sheet, 'B')['Progress %'] = '0.5';
      }),
      [
        'Row 4, Progress %: 140 is not between 0 and 100.',
        'Row 5, Progress %: "0.5" is not a whole number from 0 to 100.',
      ],
    );
  });

  test('an unreadable date, status or yes/no names its row and column', () => {
    assert.deepEqual(
      errorsOf((sheet) => {
        named(sheet, 'A').Start = '30/02/2026';
        named(sheet, 'B')['Not before'] = 'soon';
        named(sheet, 'C').Status = 'Finished';
        named(sheet, 'Launch')['Skip weekends'] = 'maybe';
      }),
      [
        'Row 4, Start: "30/02/2026" is not a date.',
        'Row 5, Not before: "soon" is not a date.',
        'Row 2, Skip weekends: "maybe" is not Yes or No.',
        'Row 6, Status: "Finished" is not Not started, In progress, Blocked or Done.',
      ],
    );
  });

  test('dates that prove both day-first and month-first are an error', () => {
    assert.deepEqual(
      errorsOf((sheet) => {
        named(sheet, 'A').Start = '16/11/2026';
        named(sheet, 'B').Start = '11/23/2026';
      }),
      ['Row 4, Start: "16/11/2026" is day first, but Row 5, Start: "11/23/2026" is month first. Use one date format.'],
    );
  });

  test('an empty task or group name is an error', () => {
    assert.deepEqual(
      errorsOf((sheet) => {
        named(sheet, 'Plan').Name = '';
        named(sheet, 'A').Name = '';
      }),
      ['Row 3: a group needs a name.', 'Row 4: Name is empty.'],
    );
  });

  test('a dependency that names nothing, two tasks, a fraction or a range is an error', () => {
    const chart = planChart({ A: { name: 'Review' }, D: { name: 'review' } });
    assert.deepEqual(
      errorsOf((sheet) => {
        sheet.records.find((record) => record.ID === 'B')['Depends on'] = 'Reveiw';
        sheet.records.find((record) => record.ID === 'C')['Depends on'] = 'Review; 3.5; 1-2';
      }, chart),
      [
        'Row 5, Depends on: no task called "Reveiw".',
        'Row 6, Depends on: "Review" is the name of #1 and #4. Use the number.',
        'Row 6, Depends on: "3.5" is not a whole task number.',
        'Row 6, Depends on: no task called "1-2".',
      ],
    );
  });

  test('a file with no Name column, or an unclosed quote, is an error', () => {
    assert.deepEqual(imported('Task,Days\nA,3\n', null).errors, ['The file has no Name column.']);
    assert.deepEqual(imported('Name,Notes\nA,"open\n', null).errors, ['Row 2: a quoted cell is never closed.']);
  });
});

describe('planner CSV with no baseline', () => {
  test('a hand-written file with Name, Group, Days and Depends on builds a chart', () => {
    const text = ['Name,Group,Days,Depends on', 'Dig,Ground,3,', 'Pour,Ground,2,Dig', 'Frame,Structure,10,Pour', 'Topped out,Structure,0,Frame'].join('\n');
    const result = imported(text, null, { filename: 'House build.csv' });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.warnings, [
      'The file has no project start. The plan starts on 19 Nov 2026.',
      'No Project row. A new chart "House build" was made.',
    ]);
    assert.deepEqual(result.chart, parseChart(result.chart));
    assert.deepEqual(
      [result.chart.id, result.chart.title, result.chart.projectStart, result.chart.skipWeekends],
      ['chart-new-7', 'House build', TODAY, false],
    );
    assert.deepEqual(result.chart.phases, [
      { id: 'phase-new-5', name: 'Ground', color: PHASE_PALETTE[0], gapRows: 0 },
      { id: 'phase-new-6', name: 'Structure', color: PHASE_PALETTE[1], gapRows: 0 },
    ]);
    assert.deepEqual(
      result.chart.tasks.map((task) => [task.id, task.name, task.phaseId, task.durationDays, task.milestone, task.dependsOn]),
      [
        ['task-new-1', 'Dig', 'phase-new-5', THREE_DAYS, false, []],
        ['task-new-2', 'Pour', 'phase-new-5', TWO_DAYS, false, ['task-new-1']],
        ['task-new-3', 'Frame', 'phase-new-6', TEN_DAYS, false, ['task-new-2']],
        ['task-new-4', 'Topped out', 'phase-new-6', 0, true, ['task-new-3']],
      ],
    );
    assert.deepEqual(
      [result.summary.baselineMatched, result.summary.revisionMatches, result.summary.unchanged, result.summary.added.length],
      [false, false, false, FOUR_DAYS],
    );
    assert.equal(result.summary.finish, '2026-12-03');
  });

  test('a file with only names gets one group and default lengths', () => {
    const result = imported('Name\nOne\nTwo\n', null);
    assert.deepEqual(result.chart.phases.map((phase) => phase.name), ['Group 1']);
    assert.deepEqual(result.chart.tasks.map((task) => task.durationDays), [DEFAULT_DURATION, DEFAULT_DURATION]);
    assert.ok(result.warnings.includes('The file names no groups. All tasks were placed in "Group 1".'));
  });

  test('typed Start dates pin only the tasks that would start earlier anyway', () => {
    const text = ['Name,Group,Start,Finish,Depends on', 'One,G,16/11/2026,20/11/2026,', 'Two,G,23/11/2026,24/11/2026,One', 'Three,G,01/12/2026,01/12/2026,Two'].join('\n');
    const result = imported(text, null);
    assert.deepEqual(result.errors, []);
    assert.equal(result.chart.projectStart, '2026-11-16');
    assert.deepEqual(
      result.chart.tasks.map((task) => [task.durationDays, task.startNoEarlierThan]),
      [
        [ONE_WEEK, null],
        [TWO_DAYS, '2026-11-23'],
        [1, '2026-12-01'],
      ],
    );
    assert.equal(result.summary.dateOrder, DATE_ORDERS.dayFirst);
  });

  test('ambiguous dates with no other evidence follow the locale and say so', () => {
    const text = 'Name,Start,Finish\nOne,02/03/2026,04/03/2026\n';
    const british = imported(text, null, { locale: 'en-GB' });
    assert.deepEqual([british.summary.dateOrder, british.summary.dateOrderGuessed], [DATE_ORDERS.dayFirst, true]);
    assert.equal(british.chart.projectStart, '2026-03-02');
    assert.ok(british.warnings.includes("Dates were read as day/month/year, from this computer's region. Check them."));
    const american = imported(text, null, { locale: 'en-US' });
    assert.equal(american.chart.projectStart, '2026-02-03');
    assert.equal(american.summary.dateOrderGuessed, true);
  });

  test('Finish not before Start settles the date order before the locale does', () => {
    const text = 'Name,Start,Finish\nOne,12/01/2026,01/02/2026\n';
    const result = imported(text, null, { locale: 'en-US' });
    assert.deepEqual([result.summary.dateOrder, result.summary.dateOrderGuessed], [DATE_ORDERS.dayFirst, false]);
  });

  test('every imported chart passes the schema, whatever was repaired', () => {
    const text = [
      'Type,#,Name,Group,Parent #,Days,Depends on,Colour,ID',
      'Project,,One,,,,,,c1',
      'Project,,Two,,,,,,c2',
      'Group,,Ground,,,,,teal,g1',
      'Group,,Ground,,,,,,g1',
      'Milestone,1,Dig,Ground,,3,1,,t1',
      ',2,Pour,,1,2,7,,t1',
      'task,2,Cure,Elsewhere,1,,Pour,,',
    ].join('\n');
    const result = imported(text, null);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.chart, parseChart(result.chart));
    assert.deepEqual(result.chart.tasks.map((task) => [task.name, task.parentId === null, task.milestone]), [
      ['Dig', true, false],
      ['Pour', false, false],
      ['Cure', false, false],
    ]);
    assert.deepEqual([result.chart.id, result.chart.title], ['c1', 'One']);
    assert.deepEqual(result.warnings, [
      'Row 3: a file has one Project row. This one was ignored.',
      'The file has no project start. The plan starts on 19 Nov 2026.',
      'Row 4, Colour: "teal" is not a colour like #3a6ff7. The colour was kept.',
      "Row 5 repeats row 4's ID and was added as a new group.",
      "Row 7 repeats row 6's ID and was added as a new task.",
      'Row 7 "Pour": link to #7 removed, that task is not in the file.',
      'Row 8 "Cure" sits under "Dig", so it stays in Ground.',
      'Row 6: a task cannot depend on itself.',
      'Row 6 "Dig" has subtasks, so it is a summary and not a milestone.',
      'Row 6 "Dig" is a summary. Its Finish and Days come from its subtasks, so the change was ignored.',
    ]);
  });

  test('a repeated # sends links to the first row that carries it', () => {
    const result = imported('#,Name,Depends on\n1,One,\n1,Two,\n,Three,1\n', null);
    assert.ok(result.warnings.includes("Row 3 repeats row 2's #. Links to #1 go to row 2."));
    assert.deepEqual(result.chart.tasks.at(-1).dependsOn, [result.chart.tasks[0].id]);
  });

  test('random edits never produce a chart the schema rejects, nor a failure with no reason', () => {
    let seed = RANDOM_SEED;
    const random = (limit) => {
      seed = (seed * RANDOM_MULTIPLIER + RANDOM_INCREMENT) % RANDOM_MODULUS;
      return seed % limit;
    };
    const charts = [syntheticChart(), planChart(), ...repositoryCharts().map((entry) => entry.chart)];
    for (let round = 0; round < RANDOM_ROUNDS; round += 1) {
      const chart = charts[random(charts.length)];
      const sheet = sheetOf(exported(chart));
      for (let edit = 0; edit <= random(RANDOM_EDITS); edit += 1) {
        const at = random(sheet.records.length);
        const action = random(RANDOM_ACTIONS);
        if (action === 0) sheet.records.splice(at, 1);
        else if (action === 1) sheet.records.splice(at, 0, { ...sheet.records[random(sheet.records.length)] });
        else if (sheet.records.length > 0) {
          sheet.records[at][sheet.header[random(sheet.header.length)]] = RANDOM_CELLS[random(RANDOM_CELLS.length)];
        }
      }
      const result = imported(textOf(sheet), random(RANDOM_ACTIONS) === 0 ? null : chart, {
        baselineRevision: random(PAIR) === 0 ? REVISION : OTHER_REVISION,
        removeMissing: [null, true, false][random(REMOVAL_CHOICES)],
      });
      if (result.chart === null) assert.ok(result.errors.length > 0);
      else {
        assert.deepEqual(result.errors, []);
        assert.deepEqual(result.chart, parseChart(result.chart));
      }
    }
  });
});
