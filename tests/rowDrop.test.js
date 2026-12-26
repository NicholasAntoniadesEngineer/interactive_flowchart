import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DROP_STATES, dropPlacementAt, phaseDropAt } from '../src/view/rowDrop.js';
import { buildRows } from '../src/view/timeline/rowLayout.js';
import { buildChart, buildTask } from './fixtures.js';

const ROW = 10;
const UPPER = 2;
const LOWER = 8;
const FAR_BELOW = 500;
const ABOVE = -5;

const chart = buildChart([
  buildTask({ id: 'p' }),
  buildTask({ id: 'p1', parentId: 'p' }),
  buildTask({ id: 'p2', parentId: 'p' }),
  buildTask({ id: 'q' }),
  buildTask({ id: 'r', phaseId: 'phase-b' }),
]);

const rowsOf = (source, collapsed = []) => buildRows(source, new Set(collapsed), ROW);

const ROWS = rowsOf(chart);

const topOf = (id) => ROWS.find((row) => row.id === id).top;

const drop = (taskId, y, { source = chart, rows = ROWS } = {}) =>
  dropPlacementAt({ chart: source, rows, y, taskId });

describe('row drop placement', () => {
  test('the upper half of a task row places the dragged task before it', () => {
    assert.deepEqual(drop('q', topOf('p') + UPPER), {
      target: { phaseId: 'phase-a', parentId: null, beforeTaskId: 'p' },
      top: topOf('p'),
      depth: 0,
      state: DROP_STATES.valid,
    });
  });

  test('the lower half of an open parent places the task as its first subtask', () => {
    assert.deepEqual(drop('q', topOf('p') + LOWER), {
      target: { phaseId: 'phase-a', parentId: 'p', beforeTaskId: 'p1' },
      top: topOf('p1'),
      depth: 1,
      state: DROP_STATES.valid,
    });
  });

  test('the lower half of a last subtask places the task at the end of that parent', () => {
    assert.deepEqual(drop('q', topOf('p2') + LOWER).target, {
      phaseId: 'phase-a',
      parentId: 'p',
      beforeTaskId: null,
    });
  });

  test('the upper half of a group row ends the group above; the lower half starts the group', () => {
    assert.deepEqual(drop('p1', topOf('phase-b') + UPPER), {
      target: { phaseId: 'phase-a', parentId: null, beforeTaskId: null },
      top: topOf('phase-b'),
      depth: 0,
      state: DROP_STATES.valid,
    });
    assert.deepEqual(drop('q', topOf('phase-b') + LOWER).target, {
      phaseId: 'phase-b',
      parentId: null,
      beforeTaskId: 'r',
    });
  });

  test('a pointer above the first row uses the first row', () => {
    assert.deepEqual(drop('q', ABOVE).target, {
      phaseId: 'phase-a',
      parentId: null,
      beforeTaskId: 'p',
    });
  });

  test('shows nothing over the dragged branch or where the task already is', () => {
    assert.equal(drop('q', topOf('q') + UPPER), null);
    assert.equal(drop('p', topOf('p1') + UPPER), null);
    assert.equal(drop('q', topOf('phase-b') + UPPER), null);
  });

  test('marks a place the task cannot go because of its links', () => {
    const linked = buildChart([
      buildTask({ id: 'p' }),
      buildTask({ id: 'p1', parentId: 'p' }),
      buildTask({ id: 'q', dependsOn: ['p'] }),
    ]);
    const rows = rowsOf(linked);
    const parentTop = rows.find((row) => row.id === 'p').top;
    assert.equal(drop('q', parentTop + LOWER, { source: linked, rows }).state, DROP_STATES.blocked);
  });

  test('a collapsed parent takes the dragged task after its whole branch', () => {
    const rows = rowsOf(chart, ['p']);
    const parentTop = rows.find((row) => row.id === 'p').top;
    assert.deepEqual(drop('r', parentTop + LOWER, { rows }).target, {
      phaseId: 'phase-a',
      parentId: null,
      beforeTaskId: 'q',
    });
  });
});

describe('group drop placement', () => {
  const groupDrop = (phaseId, y, source = chart) =>
    phaseDropAt({
      chart: source,
      rows: source === chart ? ROWS : rowsOf(source),
      y,
      phaseId,
    });
  const SLOTS_BELOW = 3;
  const GAP = 2;

  test('the upper half of a group places the dragged group before it', () => {
    assert.deepEqual(groupDrop('phase-b', topOf('phase-a') + UPPER), {
      target: {
        beforePhaseId: 'phase-a',
        gaps: { 'phase-a': 0, 'phase-b': 0 },
      },
      top: topOf('phase-a'),
      depth: 0,
      state: DROP_STATES.valid,
    });
  });

  test('a drop in the empty rows below places the group there and leaves the other groups where they were', () => {
    const lastBottom = ROWS.at(-1).top + ROW;
    const placement = groupDrop('phase-a', lastBottom + SLOTS_BELOW * ROW + UPPER);
    assert.equal(placement.target.beforePhaseId, null);
    assert.equal(placement.target.gaps['phase-a'], SLOTS_BELOW);
    assert.equal(placement.target.gaps['phase-b'], topOf('phase-b') / ROW);
    assert.equal(placement.top, lastBottom + SLOTS_BELOW * ROW);
  });

  test('a drop inside a gap places the group there and keeps the group below in place', () => {
    const gapped = {
      ...chart,
      phases: chart.phases.map((phase) =>
        phase.id === 'phase-b' ? { ...phase, gapRows: SLOTS_BELOW + GAP } : phase,
      ),
    };
    const rows = rowsOf(gapped);
    const firstBottom = rows.find((row) => row.id === 'q').top + ROW;
    const extra = {
      ...gapped,
      phases: [...gapped.phases, { id: 'phase-c', name: 'C', color: '#123456', gapRows: 0 }],
      tasks: [...gapped.tasks, buildTask({ id: 'c1', phaseId: 'phase-c' })],
    };
    const placement = phaseDropAt({
      chart: extra,
      rows: rowsOf(extra),
      y: firstBottom + ROW + UPPER,
      phaseId: 'phase-c',
    });
    assert.equal(placement.target.beforePhaseId, 'phase-b');
    assert.equal(placement.target.gaps['phase-c'], 1);
    assert.equal(placement.target.gaps['phase-b'], SLOTS_BELOW + GAP - 1 - GAP);
    assert.equal(rows.find((row) => row.id === 'phase-b').top, firstBottom + (SLOTS_BELOW + GAP) * ROW);
  });

  test('shows nothing where the group already is', () => {
    assert.equal(groupDrop('phase-a', topOf('phase-a') + UPPER), null);
    assert.equal(groupDrop('phase-b', topOf('phase-b') + UPPER), null);
  });
});

describe('task drop into empty rows', () => {
  const GAP_ROWS = 4;
  const SLOTS_ABOVE_GROUP = 3;

  test('a task dropped in a gap between groups starts a new group in that gap', () => {
    const gapped = {
      ...chart,
      phases: chart.phases.map((phase) => (phase.id === 'phase-b' ? { ...phase, gapRows: GAP_ROWS } : phase)),
    };
    const rows = rowsOf(gapped);
    const groupB = rows.find((row) => row.id === 'phase-b');
    const placement = dropPlacementAt({
      chart: gapped,
      rows,
      y: groupB.top - SLOTS_ABOVE_GROUP * ROW + UPPER,
      taskId: 'q',
    });
    assert.deepEqual(placement.target, {
      newGroup: { beforePhaseId: 'phase-b', gapRows: 1, gaps: { 'phase-a': 0, 'phase-b': 1 } },
    });
  });

  test('a task dropped below everything starts a new group where it was dropped', () => {
    const placement = drop('q', FAR_BELOW);
    assert.equal(placement.target.newGroup.beforePhaseId, null);
    assert.ok(placement.target.newGroup.gapRows > 0);
    assert.equal(placement.top, Math.floor(FAR_BELOW / ROW) * ROW);
  });
});
