import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dayFromIso } from '../src/domain/calendar.js';
import { scheduleChart } from '../src/domain/schedule.js';
import { SUMMARY_SEPARATOR, formatDateRange, formatDayMonth } from '../src/view/format.js';
import {
  CARD_LAYOUT,
  LINE_LAYOUT,
  PICK_STATES,
  createListDescriber,
  listLayoutOf,
  pickStateOf,
  progressShare,
  taskMeta,
} from '../src/view/listRowModel.js';
import { buildRows } from '../src/view/timeline/rowLayout.js';
import { THREE_DAYS, buildChart, buildTask } from './fixtures.js';

const ROW_HEIGHT = 48;
const PART_DONE = 40;
const PART_SHARE = 0.4;
const PHASE_A_TASKS = 6;

const day = (iso) => dayFromIso(iso);

const chart = buildChart([
  buildTask({ id: 'design', name: 'Design', owner: 'Ann', status: 'in-progress', progressPercent: PART_DONE }),
  buildTask({ id: 'build', name: 'Build', dependsOn: ['design'], durationDays: THREE_DAYS }),
  buildTask({ id: 'launch', name: 'Launch', dependsOn: ['build'], durationDays: 0, milestone: true }),
  buildTask({ id: 'parent', name: 'Parent' }),
  buildTask({ id: 'child-a', name: 'Child A', parentId: 'parent' }),
  buildTask({ id: 'child-b', name: 'Child B', parentId: 'parent' }),
  buildTask({ id: 'spare', name: 'Spare', phaseId: 'phase-b' }),
]);
const schedule = scheduleChart(chart);
const rows = buildRows(chart, new Set(), ROW_HEIGHT);
const rowOf = (id) => rows.find((row) => row.id === id);
const viewModel = { chart, schedule, showCritical: true };
const join = (...parts) => parts.join(SUMMARY_SEPARATOR);

describe('listLayoutOf', () => {
  test('cards on the phone, lines in short landscape, none elsewhere', () => {
    assert.equal(listLayoutOf('phone'), CARD_LAYOUT);
    assert.equal(listLayoutOf('short'), LINE_LAYOUT);
    assert.equal(listLayoutOf('tablet'), null);
    assert.equal(listLayoutOf('wide'), null);
  });

  test('ignores inherited names', () => {
    assert.equal(listLayoutOf('toString'), null);
  });
});

describe('pickStateOf', () => {
  const task = rowOf('build');
  const group = rowOf('phase-a');
  const targets = (id) => id === 'build';

  test('browse mode marks nothing', () => {
    assert.equal(pickStateOf(task, { kind: 'browse' }, targets), null);
  });

  test('select mode marks every task row and no group row', () => {
    assert.equal(pickStateOf(task, { kind: 'select' }, targets), PICK_STATES.select);
    assert.equal(pickStateOf(group, { kind: 'select' }, targets), null);
  });

  test('link mode marks the source, the targets and the rest', () => {
    assert.equal(pickStateOf(task, { kind: 'link', taskId: 'build' }, targets), PICK_STATES.source);
    assert.equal(pickStateOf(task, { kind: 'link', taskId: 'launch' }, targets), PICK_STATES.target);
    assert.equal(pickStateOf(rowOf('design'), { kind: 'link', taskId: 'launch' }, targets), PICK_STATES.blocked);
  });

  test('rejects an unknown mode', () => {
    assert.throws(() => pickStateOf(task, { kind: 'drag' }, targets), RangeError);
  });
});

describe('taskMeta', () => {
  const { calendar } = schedule;

  test('a task shows its dates, working days and owner', () => {
    const meta = taskMeta({ task: rowOf('design').task, span: schedule.tasks.get('design'), calendar, childCount: 0 });
    assert.equal(meta, join(formatDateRange(day('2026-11-16'), day('2026-11-20')), '5d', 'Ann'));
  });

  test('leaves out an empty owner', () => {
    const meta = taskMeta({ task: rowOf('build').task, span: schedule.tasks.get('build'), calendar, childCount: 0 });
    assert.equal(meta, join(formatDateRange(day('2026-11-23'), day('2026-11-25')), '3d'));
  });

  test('a milestone shows one date', () => {
    const meta = taskMeta({ task: rowOf('launch').task, span: schedule.tasks.get('launch'), calendar, childCount: 0 });
    assert.equal(meta, formatDayMonth(day('2026-11-26')));
  });

  test('a summary shows its range and subtask count', () => {
    const meta = taskMeta({ task: rowOf('parent').task, span: schedule.tasks.get('parent'), calendar, childCount: 2 });
    assert.equal(meta, join(formatDateRange(day('2026-11-16'), day('2026-11-20')), '2 subtasks'));
  });
});

describe('progressShare', () => {
  test('is the progress as a share, and zero for a summary', () => {
    assert.equal(progressShare({ progressPercent: PART_DONE }, false), PART_SHARE);
    assert.equal(progressShare({ progressPercent: PART_DONE }, true), 0);
  });
});

describe('createListDescriber', () => {
  test('a card carries its meta, critical flag and progress', () => {
    const details = createListDescriber(viewModel, CARD_LAYOUT)(rowOf('design'), null);
    assert.equal(details.layout, CARD_LAYOUT);
    assert.equal(details.critical, true);
    assert.equal(details.progress, PART_SHARE);
    assert.ok(details.meta.endsWith('Ann'));
  });

  test('a summary card counts its subtasks', () => {
    const details = createListDescriber(viewModel, CARD_LAYOUT)(rowOf('parent'), null);
    assert.equal(details.summary, true);
    assert.equal(details.progress, 0);
    assert.ok(details.meta.endsWith('2 subtasks'));
  });

  test('critical needs the critical path to be shown', () => {
    const details = createListDescriber({ ...viewModel, showCritical: false }, CARD_LAYOUT)(rowOf('design'), null);
    assert.equal(details.critical, false);
  });

  test('a line keeps only the name', () => {
    const details = createListDescriber(viewModel, LINE_LAYOUT)(rowOf('design'), PICK_STATES.select);
    assert.equal(details.meta, null);
    assert.equal(details.pin, null);
    assert.equal(details.critical, false);
    assert.equal(details.pick, PICK_STATES.select);
  });

  test('a group card shows its task count and range', () => {
    const details = createListDescriber(viewModel, CARD_LAYOUT)(rowOf('phase-a'), null);
    assert.equal(details.count, PHASE_A_TASKS);
    assert.equal(details.range, formatDateRange(day('2026-11-16'), day('2026-11-25')));
  });

  test('a group line has no range', () => {
    assert.equal(createListDescriber(viewModel, LINE_LAYOUT)(rowOf('phase-a'), null).range, '');
  });
});
