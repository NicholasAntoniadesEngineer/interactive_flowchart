import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { phonePlacement } from '../src/view/shell/phonePlacement.js';
import { buildChart, buildTask } from './fixtures.js';

const chart = buildChart([
  buildTask({ id: 'first' }),
  buildTask({ id: 'parent' }),
  buildTask({ id: 'child', parentId: 'parent' }),
  buildTask({ id: 'later', phaseId: 'phase-b' }),
]);

const viewModelWith = ({ taskIds = [], phase = null, source = chart } = {}) => ({
  chart: source,
  selectedTaskIds: new Set(taskIds),
  selectedPhase: phase,
});

describe('phone placement', () => {
  test('adds after the one selected task', () => {
    assert.deepEqual(phonePlacement(viewModelWith({ taskIds: ['first'] })), {
      afterTaskId: 'first',
      select: true,
    });
  });

  test('adds after the last selected task in row order', () => {
    assert.deepEqual(phonePlacement(viewModelWith({ taskIds: ['later', 'child', 'first'] })), {
      afterTaskId: 'later',
      select: true,
    });
  });

  test('a nested task counts by its row, not by the chart order', () => {
    const reordered = buildChart([
      buildTask({ id: 'child', parentId: 'parent' }),
      buildTask({ id: 'parent' }),
      buildTask({ id: 'first' }),
    ]);
    assert.deepEqual(
      phonePlacement(viewModelWith({ taskIds: ['child', 'first'], source: reordered })),
      { afterTaskId: 'first', select: true },
    );
  });

  test('adds at the end of the selected group', () => {
    assert.deepEqual(phonePlacement(viewModelWith({ phase: chart.phases[0] })), {
      phaseId: 'phase-a',
      select: true,
    });
  });

  test('adds at the end of the last group when nothing is selected', () => {
    assert.deepEqual(phonePlacement(viewModelWith()), { phaseId: 'phase-b', select: true });
  });

  test('leaves the group to the action when the chart has none', () => {
    const empty = buildChart([], { phases: [] });
    assert.deepEqual(phonePlacement(viewModelWith({ source: empty })), { select: true });
  });
});
