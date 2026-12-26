import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { buildRows, rowsHeight } from '../src/view/timeline/rowLayout.js';
import { buildChart, buildTask } from './fixtures.js';

const ROW = 30;
const GAP = 3;
const SECOND_GROUP_ROW = 2;
const LAST_ROW = 3;

describe('space above groups', () => {
  const chart = (gapRows) => {
    const base = buildChart([buildTask({ id: 'a' }), buildTask({ id: 'b', phaseId: 'phase-b' })]);
    return {
      ...base,
      phases: base.phases.map((phase, position) => (position === 1 ? { ...phase, gapRows } : phase)),
    };
  };

  test('a gap pushes its group and everything after it down by whole rows', () => {
    const plain = buildRows(chart(0), new Set(), ROW);
    const spaced = buildRows(chart(GAP), new Set(), ROW);
    assert.deepEqual(
      plain.map((row) => row.top),
      [0, ROW, ROW * SECOND_GROUP_ROW, ROW * LAST_ROW],
    );
    assert.deepEqual(
      spaced.map((row) => row.top),
      [0, ROW, ROW * (SECOND_GROUP_ROW + GAP), ROW * (LAST_ROW + GAP)],
    );
    assert.equal(rowsHeight(spaced), rowsHeight(plain) + GAP * ROW);
  });

  test('a collapsed group keeps its gap', () => {
    const rows = buildRows(chart(GAP), new Set(['phase-b']), ROW);
    assert.equal(rows.at(-1).top, ROW * (SECOND_GROUP_ROW + GAP));
  });

  test('no rows have no height', () => {
    assert.equal(rowsHeight([]), 0);
  });
});

describe('placing into empty rows', async () => {
  const { arrangePhase, placeTaskInNewGroup } = await import('../src/domain/chartEdits.js');
  const GAP_TWO = 2;
  const base = buildChart([buildTask({ id: 'a' }), buildTask({ id: 'b', phaseId: 'phase-b' })]);

  test('a task dropped into empty rows starts its own group there and moves its subtasks with it', () => {
    const chart = buildChart([
      buildTask({ id: 'a' }),
      buildTask({ id: 'a1', parentId: 'a' }),
      buildTask({ id: 'b', phaseId: 'phase-b' }),
    ]);
    const phase = { id: 'phase-new', name: 'Group 3', color: '#123456', gapRows: 0 };
    const moved = placeTaskInNewGroup(chart, 'a', {
      phase,
      beforePhaseId: null,
      gapRows: GAP_TWO,
      gaps: { 'phase-a': 0, 'phase-b': 0 },
    });
    assert.deepEqual(
      moved.phases.map((group) => [group.id, group.gapRows]),
      [
        ['phase-a', 0],
        ['phase-b', 0],
        ['phase-new', GAP_TWO],
      ],
    );
    assert.deepEqual(
      moved.tasks.filter((task) => task.phaseId === 'phase-new').map((task) => task.id),
      ['a', 'a1'],
    );
  });

  test('arranging a group sets its order and every gap at once', () => {
    const arranged = arrangePhase(base, 'phase-a', {
      beforePhaseId: null,
      gaps: { 'phase-b': GAP_TWO, 'phase-a': 1 },
    });
    assert.deepEqual(
      arranged.phases.map((phase) => [phase.id, phase.gapRows]),
      [
        ['phase-b', GAP_TWO],
        ['phase-a', 1],
      ],
    );
    assert.equal(
      arrangePhase(base, 'phase-a', {
        beforePhaseId: 'phase-b',
        gaps: { 'phase-a': 0, 'phase-b': 0 },
      }),
      base,
    );
  });
});
