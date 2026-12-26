import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dayFromIso } from '../src/domain/calendar.js';
import { scheduleChart } from '../src/domain/schedule.js';
import { collapsedAfterReveal } from '../src/app/collapsible.js';
import { isLate, summarizeChart } from '../src/view/listSummary.js';
import { THREE_DAYS, buildChart, buildTask } from './fixtures.js';

const OPEN_LATE = 3;
const BUILD_IN_PROGRESS_LATE = 2;

const day = (iso) => dayFromIso(iso);

const planChart = (overrides = {}) =>
  buildChart([
    buildTask({ id: 'launch-prep', name: 'Prepare launch', phaseId: 'phase-b' }),
    buildTask({ id: 'design', name: 'Design', status: overrides.design ?? 'not-started' }),
    buildTask({
      id: 'build',
      name: 'Build',
      dependsOn: ['design'],
      durationDays: THREE_DAYS,
      status: overrides.build ?? 'not-started',
    }),
    buildTask({
      id: 'launch',
      name: 'Launch',
      dependsOn: ['build'],
      durationDays: 0,
      milestone: true,
      status: overrides.launch ?? 'not-started',
    }),
    buildTask({
      id: 'review',
      name: 'Review',
      durationDays: 0,
      milestone: true,
      startNoEarlierThan: '2026-12-01',
    }),
  ]);

const summaryOf = (chart, today) => summarizeChart({ chart, schedule: scheduleChart(chart), today });

describe('summarizeChart', () => {
  test('finishes on the last working day of the plan', () => {
    assert.equal(summaryOf(planChart(), day('2026-11-16')).finish, day('2026-11-30'));
  });

  test('counts nothing late on the first day', () => {
    const summary = summaryOf(planChart(), day('2026-11-16'));
    assert.equal(summary.lateCount, 0);
    assert.equal(summary.firstLateId, null);
  });

  test('counts open tasks that finished before today or never started', () => {
    const summary = summaryOf(planChart({ build: 'in-progress' }), day('2026-11-24'));
    assert.equal(summary.lateCount, BUILD_IN_PROGRESS_LATE);
    assert.equal(summary.firstLateId, 'design');
  });

  test('a not-started task is late once its start has passed', () => {
    assert.equal(summaryOf(planChart(), day('2026-11-24')).lateCount, OPEN_LATE);
  });

  test('done tasks are never late', () => {
    const summary = summaryOf(planChart({ design: 'done', build: 'done' }), day('2026-11-24'));
    assert.equal(summary.firstLateId, 'launch-prep');
  });

  test('takes the first late task in row order, not chart order', () => {
    const summary = summaryOf(planChart(), day('2026-11-30'));
    assert.equal(summary.firstLateId, 'design');
  });

  test('names the earliest open milestone from today on', () => {
    const summary = summaryOf(planChart(), day('2026-11-17'));
    assert.deepEqual(summary.next, { taskId: 'launch', name: 'Launch', day: day('2026-11-26') });
  });

  test('skips done milestones and has none after the last one', () => {
    assert.equal(summaryOf(planChart({ launch: 'done' }), day('2026-11-17')).next.taskId, 'review');
    assert.equal(summaryOf(planChart(), day('2026-12-02')).next, null);
  });

  test('a milestone due today is still next', () => {
    assert.equal(summaryOf(planChart(), day('2026-11-26')).next.taskId, 'launch');
  });

  test('ignores summary tasks', () => {
    const chart = buildChart([
      buildTask({ id: 'parent', name: 'Parent' }),
      buildTask({ id: 'child', name: 'Child', parentId: 'parent', status: 'done' }),
    ]);
    assert.equal(summaryOf(chart, day('2026-12-01')).lateCount, 0);
  });
});

describe('isLate', () => {
  const span = { start: day('2026-11-16'), end: day('2026-11-21') };
  const finish = day('2026-11-20');

  test('an in-progress task is late only after its finish', () => {
    const task = { status: 'in-progress' };
    assert.equal(isLate({ task, span, finish, today: day('2026-11-20') }), false);
    assert.equal(isLate({ task, span, finish, today: day('2026-11-23') }), true);
  });

  test('a blocked task is late only after its finish', () => {
    assert.equal(isLate({ task: { status: 'blocked' }, span, finish, today: day('2026-11-17') }), false);
  });
});

describe('collapsedAfterReveal', () => {
  const chart = buildChart([
    buildTask({ id: 'parent', name: 'Parent' }),
    buildTask({ id: 'child', name: 'Child', parentId: 'parent' }),
    buildTask({ id: 'other', name: 'Other', phaseId: 'phase-b' }),
  ]);

  test('opens the group and every ancestor of the task', () => {
    const collapsed = new Set(['phase-a', 'parent', 'phase-b']);
    assert.deepEqual(collapsedAfterReveal(chart, collapsed, 'child'), ['phase-b']);
  });

  test('keeps the set when the task is already shown', () => {
    assert.deepEqual(collapsedAfterReveal(chart, new Set(['phase-a']), 'other'), ['phase-a']);
  });

  test('rejects an unknown task', () => {
    assert.throws(() => collapsedAfterReveal(chart, new Set(), 'missing'), RangeError);
  });
});
