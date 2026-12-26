import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isoFromDay } from '../src/domain/calendar.js';
import {
  ChartEditError,
  addDependency,
  addTask,
  indentTask,
  outdentTask,
  removeTask,
  updateTask,
} from '../src/domain/chartEdits.js';
import { parseChart } from '../src/domain/chartSchema.js';
import { scheduleChart } from '../src/domain/schedule.js';
import { buildRows } from '../src/view/timeline/rowLayout.js';
import { ONE_WEEK, THREE_DAYS, TWO_DAYS, buildChart, buildTask } from './fixtures.js';

const ROW_HEIGHT = 1;

const nested = buildChart([
  buildTask({ id: 'design' }),
  buildTask({ id: 'build', dependsOn: ['design'] }),
  buildTask({ id: 'api', parentId: 'build', durationDays: THREE_DAYS }),
  buildTask({ id: 'ui', parentId: 'build', durationDays: TWO_DAYS, dependsOn: ['api'] }),
  buildTask({ id: 'launch', dependsOn: ['build'], durationDays: 0, milestone: true }),
]);

describe('nested tasks', () => {
  test('children inherit the parent links and the parent spans its children', () => {
    const schedule = scheduleChart(nested);
    const day = (id, key) => isoFromDay(schedule.tasks.get(id)[key]);
    assert.equal(day('api', 'start'), '2026-11-23');
    assert.equal(day('ui', 'start'), '2026-11-26');
    assert.equal(day('build', 'start'), '2026-11-23');
    assert.equal(schedule.tasks.get('build').end, schedule.tasks.get('ui').end);
    assert.equal(schedule.tasks.get('build').summary, true);
    assert.equal(day('launch', 'start'), '2026-11-30');
  });

  test('rows nest children under parents with depth and respect collapse', () => {
    const rows = buildRows(nested, new Set(), ROW_HEIGHT);
    assert.deepEqual(
      rows.filter((row) => row.kind === 'task').map((row) => [row.id, row.depth]),
      [['design', 0], ['build', 0], ['api', 1], ['ui', 1], ['launch', 0]],
    );
    const collapsed = buildRows(nested, new Set(['build']), ROW_HEIGHT);
    assert.equal(collapsed.some((row) => row.id === 'api'), false);
  });

  test('adding a child places it after the parent subtree', () => {
    const next = addTask(nested, buildTask({ id: 'docs', parentId: 'build' }));
    assert.deepEqual(
      next.tasks.map((task) => task.id),
      ['design', 'build', 'api', 'ui', 'docs', 'launch'],
    );
    assert.doesNotThrow(() => parseChart(next));
  });

  test('a milestone becomes a summary when it gains a child', () => {
    const next = addTask(nested, buildTask({ id: 'prep', parentId: 'launch' }));
    assert.equal(next.tasks.find((task) => task.id === 'launch').milestone, false);
    assert.doesNotThrow(() => parseChart(next));
  });

  test('removing a parent removes its subtree and links to it', () => {
    const next = removeTask(nested, 'build');
    assert.deepEqual(next.tasks.map((task) => task.id), ['design', 'launch']);
    assert.deepEqual(next.tasks[1].dependsOn, []);
  });

  test('indent nests under the previous sibling and outdent restores it', () => {
    assert.throws(() => indentTask(nested, 'launch'), ChartEditError);
    const flat = buildChart([buildTask({ id: 'a' }), buildTask({ id: 'b', durationDays: ONE_WEEK })]);
    const nestedB = indentTask(flat, 'b');
    assert.equal(nestedB.tasks[1].parentId, 'a');
    assert.equal(outdentTask(nestedB, 'b').tasks[1].parentId, null);
  });

  test('links between a task and its own parent are refused', () => {
    assert.throws(() => addDependency(nested, 'api', 'build'), ChartEditError);
    assert.throws(() => updateTask(nested, 'build', { milestone: true }), ChartEditError);
    assert.throws(
      () => parseChart({ ...nested, tasks: nested.tasks.map((task) => (task.id === 'api' ? { ...task, dependsOn: ['build'] } : task)) }),
      /own parent/,
    );
  });
});
