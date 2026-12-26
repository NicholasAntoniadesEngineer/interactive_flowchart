import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  ChartEditError,
  MOVE_DOWN,
  MOVE_UP,
  addDependency,
  moveTarget,
  moveTask,
  placePhase,
  placeTask,
  removeDependency,
  removePhase,
  resetLinkRoute,
  setLinkRoute,
  removeTask,
  updateTask,
} from '../src/domain/chartEdits.js';
import { PROGRESS_MAX } from '../src/domain/chart.js';
import { buildChart, buildTask } from './fixtures.js';

const chart = buildChart([
  buildTask({ id: 'a' }),
  buildTask({ id: 'b', dependsOn: ['a'] }),
  buildTask({ id: 'c', phaseId: 'phase-b', dependsOn: ['b'] }),
]);

describe('chart edits', () => {
  test('refuses links that create a loop', () => {
    assert.throws(() => addDependency(chart, 'a', 'c'), ChartEditError);
    assert.throws(() => addDependency(chart, 'b', 'a'), ChartEditError);
  });

  test('removing a task removes links to it', () => {
    const next = removeTask(chart, 'b');
    assert.deepEqual(next.tasks.find((task) => task.id === 'c').dependsOn, []);
  });

  test('removing a phase removes its tasks and their links', () => {
    const next = removePhase(chart, 'phase-a');
    assert.deepEqual(
      next.tasks.map((task) => [task.id, task.dependsOn]),
      [['c', []]],
    );
  });

  test('marking a task milestone zeroes its duration', () => {
    const next = updateTask(chart, 'a', { milestone: true });
    assert.equal(next.tasks[0].durationDays, 0);
  });

  test('marking a task done completes its progress', () => {
    const next = updateTask(chart, 'a', { status: 'done' });
    assert.equal(next.tasks[0].progressPercent, PROGRESS_MAX);
  });

  test('moves a task among its siblings, then across a group boundary', () => {
    assert.deepEqual(
      moveTask(chart, 'b', MOVE_UP).tasks.map((task) => task.id),
      ['b', 'a', 'c'],
    );
    const crossed = moveTask(chart, 'c', MOVE_UP);
    assert.deepEqual(
      crossed.tasks.map((task) => [task.id, task.phaseId]),
      [['a', 'phase-a'], ['b', 'phase-a'], ['c', 'phase-a']],
    );
    assert.deepEqual(
      moveTask(chart, 'b', MOVE_DOWN).tasks.map((task) => [task.id, task.phaseId]),
      [['a', 'phase-a'], ['b', 'phase-b'], ['c', 'phase-b']],
    );
    assert.equal(moveTask(chart, 'a', MOVE_UP), chart);
    assert.equal(moveTask(chart, 'c', MOVE_DOWN), chart);
  });

  test('refuses a move step other than one up or one down', () => {
    const TWO_STEPS = 2;
    assert.throws(() => moveTarget(chart, 'a', TWO_STEPS), RangeError);
  });
});

const tree = buildChart([
  buildTask({ id: 'p' }),
  buildTask({ id: 'p1', parentId: 'p' }),
  buildTask({ id: 'p2', parentId: 'p' }),
  buildTask({ id: 'q' }),
  buildTask({ id: 'r', phaseId: 'phase-b' }),
]);

const order = (next) => next.tasks.map((task) => `${task.id}:${task.phaseId}:${task.parentId ?? '-'}`);

describe('placing a task', () => {
  test('places a task before a sibling', () => {
    assert.deepEqual(order(placeTask(tree, 'q', { phaseId: 'phase-a', parentId: null, beforeTaskId: 'p' })), [
      'q:phase-a:-',
      'p:phase-a:-',
      'p1:phase-a:p',
      'p2:phase-a:p',
      'r:phase-b:-',
    ]);
  });

  test('moves a whole branch into another group, keeping its subtasks', () => {
    assert.deepEqual(order(placeTask(tree, 'p', { phaseId: 'phase-b', parentId: null, beforeTaskId: null })), [
      'q:phase-a:-',
      'r:phase-b:-',
      'p:phase-b:-',
      'p1:phase-b:p',
      'p2:phase-b:p',
    ]);
  });

  test('places a task inside a parent before its first subtask', () => {
    assert.deepEqual(order(placeTask(tree, 'r', { phaseId: 'phase-a', parentId: 'p', beforeTaskId: 'p1' })), [
      'p:phase-a:-',
      'r:phase-a:p',
      'p1:phase-a:p',
      'p2:phase-a:p',
      'q:phase-a:-',
    ]);
  });

  test('appends to the end of a parent when no sibling follows', () => {
    assert.deepEqual(order(placeTask(tree, 'q', { phaseId: 'phase-a', parentId: 'p', beforeTaskId: null })), [
      'p:phase-a:-',
      'p1:phase-a:p',
      'p2:phase-a:p',
      'q:phase-a:p',
      'r:phase-b:-',
    ]);
  });

  test('returns the same chart when nothing moves', () => {
    assert.equal(placeTask(tree, 'q', { phaseId: 'phase-a', parentId: null, beforeTaskId: null }), tree);
    assert.equal(placeTask(tree, 'p', { phaseId: 'phase-a', parentId: null, beforeTaskId: 'p' }), tree);
    assert.equal(placeTask(tree, 'p', { phaseId: 'phase-a', parentId: null, beforeTaskId: 'p1' }), tree);
  });

  test('refuses to place a task inside itself or beside a task with another parent', () => {
    assert.throws(() => placeTask(tree, 'p', { phaseId: 'phase-a', parentId: 'p1', beforeTaskId: null }), ChartEditError);
    assert.throws(() => placeTask(tree, 'q', { phaseId: 'phase-a', parentId: null, beforeTaskId: 'p1' }), ChartEditError);
    assert.throws(() => placeTask(tree, 'q', { phaseId: 'phase-b', parentId: 'p', beforeTaskId: null }), ChartEditError);
    assert.throws(() => placeTask(tree, 'q', { phaseId: 'phase-c', parentId: null, beforeTaskId: null }), ChartEditError);
  });

  test('refuses a place that would make the links loop through the new parent', () => {
    const looping = buildChart([
      buildTask({ id: 'p', dependsOn: ['y'] }),
      buildTask({ id: 'c', parentId: 'p' }),
      buildTask({ id: 'y', dependsOn: ['z'] }),
      buildTask({ id: 'z' }),
    ]);
    assert.throws(
      () => placeTask(looping, 'z', { phaseId: 'phase-a', parentId: 'p', beforeTaskId: 'c' }),
      /links loop/,
    );
  });

  test('a move that leaves every sibling list as it was keeps the chart, whatever the stored order', () => {
    const only = buildChart([buildTask({ id: 'only' }), buildTask({ id: 'other', phaseId: 'phase-b' })]);
    assert.equal(placeTask(only, 'only', { phaseId: 'phase-a', parentId: null, beforeTaskId: null }), only);
  });

  test('refuses to place a task under a parent it is linked to', () => {
    const linked = buildChart([buildTask({ id: 'p' }), buildTask({ id: 'q', dependsOn: ['p'] })]);
    assert.throws(() => placeTask(linked, 'q', { phaseId: 'phase-a', parentId: 'p', beforeTaskId: null }), ChartEditError);
  });
});

const threeGroups = buildChart([buildTask({ id: 'a', phaseId: 'one' })], {
  phases: [
    { id: 'one', name: 'One', color: '#3a6ff7', gapRows: 0 },
    { id: 'two', name: 'Two', color: '#0f9d8a', gapRows: 0 },
    { id: 'three', name: 'Three', color: '#c2410c', gapRows: 0 },
  ],
});

const groupOrder = (next) => next.phases.map((phase) => phase.id);

describe('placing a group', () => {
  test('places a group before another or at the end', () => {
    assert.deepEqual(groupOrder(placePhase(threeGroups, 'three', 'one')), ['three', 'one', 'two']);
    assert.deepEqual(groupOrder(placePhase(threeGroups, 'one', null)), ['two', 'three', 'one']);
  });

  test('returns the same chart when nothing moves', () => {
    assert.equal(placePhase(threeGroups, 'one', 'two'), threeGroups);
    assert.equal(placePhase(threeGroups, 'two', 'two'), threeGroups);
    assert.equal(placePhase(threeGroups, 'three', null), threeGroups);
  });

  test('refuses an unknown group', () => {
    assert.throws(() => placePhase(threeGroups, 'four', null), ChartEditError);
    assert.throws(() => placePhase(threeGroups, 'one', 'four'), ChartEditError);
  });
});

describe('link routes', () => {
  const DAYS = 2.5;
  const ROUTE = [{ x: DAYS, y: 1 }];
  const STEPPED = [{ x: DAYS, y: -DAYS }, { x: -DAYS, y: 1 }];
  const linked = buildChart([
    buildTask({ id: 'a' }),
    buildTask({ id: 'b', dependsOn: ['a'] }),
    buildTask({ id: 'c', phaseId: 'phase-b', dependsOn: ['b'] }),
  ]);

  test('stores a route, keeps the chart for the same route and resets to none', () => {
    const bent = setLinkRoute(linked, 'a', 'b', STEPPED);
    assert.deepEqual(bent.linkBends, { b: { a: STEPPED } });
    assert.equal(setLinkRoute(bent, 'a', 'b', STEPPED), bent);
    assert.deepEqual(resetLinkRoute(bent, 'a', 'b').linkBends, {});
    assert.equal(resetLinkRoute(linked, 'a', 'b'), linked);
  });

  test('refuses a route for a missing link, out of reach, empty or too long', () => {
    const FAR = 4000;
    const HIGH = 101;
    const TOO_MANY = 25;
    assert.throws(() => setLinkRoute(linked, 'c', 'a', ROUTE), ChartEditError);
    assert.throws(() => setLinkRoute(linked, 'a', 'b', [{ x: FAR, y: 1 }]), RangeError);
    assert.throws(() => setLinkRoute(linked, 'a', 'b', [{ x: DAYS, y: HIGH }]), RangeError);
    assert.throws(() => setLinkRoute(linked, 'a', 'b', []), ChartEditError);
    assert.throws(() => setLinkRoute(linked, 'a', 'b', Array.from({ length: TOO_MANY }, () => ({ x: DAYS, y: 1 }))), ChartEditError);
  });

  test('removing a link, a task or a group removes its routes', () => {
    const bent = setLinkRoute(setLinkRoute(linked, 'a', 'b', ROUTE), 'b', 'c', ROUTE);
    assert.deepEqual(removeDependency(bent, 'b', 'a').linkBends, { c: { b: ROUTE } });
    assert.deepEqual(removeTask(bent, 'a').linkBends, { c: { b: ROUTE } });
    assert.deepEqual(removePhase(bent, 'phase-b').linkBends, { b: { a: ROUTE } });
  });
});
