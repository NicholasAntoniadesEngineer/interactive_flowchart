import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dayFromIso, isoFromDay } from '../src/domain/calendar.js';
import { shiftTasks, startAtEarliestTask } from '../src/domain/bulkEdits.js';
import { parseChart } from '../src/domain/chartSchema.js';
import { scheduleChart } from '../src/domain/schedule.js';
import { planMove } from '../src/view/timeline/multiMove.js';
import { buildChart, buildTask } from './fixtures.js';

const ONE_WEEK_BACK = -7;
const ONE_WEEK_ON = 7;
const PLAN_START = '2026-11-16';
const WEEK_BEFORE = '2026-11-09';
const WEEK_AFTER = '2026-11-23';

const plan = () =>
  buildChart([
    buildTask({ id: 'landed', durationDays: 0, milestone: true }),
    buildTask({ id: 'medical', dependsOn: ['landed'] }),
    buildTask({ id: 'flat', phaseId: 'phase-b' }),
  ]);

const startOf = (chart, taskId) => isoFromDay(scheduleChart(chart).tasks.get(taskId).start);

describe('the plan start follows the earliest task', () => {
  test('dragging a task before the plan start moves the plan start with it', () => {
    const moved = shiftTasks(plan(), ['landed'], ONE_WEEK_BACK);
    assert.equal(moved.projectStart, WEEK_BEFORE);
    assert.equal(startOf(moved, 'landed'), WEEK_BEFORE);
    assert.equal(startOf(moved, 'medical'), WEEK_BEFORE);
    parseChart(moved);
  });

  test('tasks that were not dragged stay where they were', () => {
    const moved = shiftTasks(plan(), ['landed'], ONE_WEEK_BACK);
    assert.equal(startOf(moved, 'flat'), PLAN_START);
    assert.equal(moved.tasks.find((task) => task.id === 'flat').startNoEarlierThan, PLAN_START);
  });

  test('moving every first task later moves the plan start later', () => {
    const chart = buildChart([buildTask({ id: 'only' }), buildTask({ id: 'next', dependsOn: ['only'] })]);
    const moved = shiftTasks(chart, ['only'], ONE_WEEK_ON);
    assert.equal(moved.projectStart, WEEK_AFTER);
    assert.equal(startOf(moved, 'only'), WEEK_AFTER);
  });

  test('a later move of one task leaves the plan start alone while another task still starts there', () => {
    assert.equal(shiftTasks(plan(), ['flat'], ONE_WEEK_ON).projectStart, PLAN_START);
  });

  test('a chart already starting at its earliest task is unchanged', () => {
    const chart = plan();
    assert.equal(startAtEarliestTask(chart), chart);
  });

  test('a drag before the plan start is not reported as limited', () => {
    const chart = plan();
    const moved = planMove({ chart, schedule: scheduleChart(chart), taskIds: ['landed'], dayDelta: ONE_WEEK_BACK });
    assert.equal(moved.limited, false);
    assert.equal(moved.schedule.tasks.get('landed').start, dayFromIso(WEEK_BEFORE));
  });

  test('a task waiting for another still cannot start before it ends', () => {
    const chart = plan();
    const moved = planMove({ chart, schedule: scheduleChart(chart), taskIds: ['medical'], dayDelta: ONE_WEEK_BACK });
    assert.equal(moved.limited, true);
  });

  test('with several tasks on the first date, moving one later keeps the plan start, moving all of them moves it', () => {
    const chart = buildChart([buildTask({ id: 'first' }), buildTask({ id: 'second' }), buildTask({ id: 'third' })]);
    const one = shiftTasks(chart, ['first'], ONE_WEEK_ON);
    assert.equal(one.projectStart, PLAN_START);
    assert.equal(startOf(one, 'second'), PLAN_START);
    const all = shiftTasks(chart, ['first', 'second', 'third'], ONE_WEEK_ON);
    assert.equal(all.projectStart, WEEK_AFTER);
  });

  test('with several tasks on the first date, moving one earlier leaves the others where they were', () => {
    const chart = buildChart([buildTask({ id: 'first' }), buildTask({ id: 'second' })]);
    const moved = shiftTasks(chart, ['first'], ONE_WEEK_BACK);
    assert.equal(moved.projectStart, WEEK_BEFORE);
    assert.equal(startOf(moved, 'second'), PLAN_START);
  });
});
