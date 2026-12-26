import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isoFromDay } from '../src/domain/calendar.js';
import { scheduleChart } from '../src/domain/schedule.js';
import { THREE_DAYS, TWO_DAYS, buildChart, buildTask } from './fixtures.js';

const startOf = (schedule, taskId) => isoFromDay(schedule.tasks.get(taskId).start);

describe('scheduleChart', () => {
  const chart = buildChart([
    buildTask({ id: 'design' }),
    buildTask({ id: 'build', dependsOn: ['design'], durationDays: THREE_DAYS }),
    buildTask({ id: 'docs', dependsOn: ['design'], durationDays: TWO_DAYS }),
    buildTask({ id: 'launch', dependsOn: ['build', 'docs'], durationDays: 0, milestone: true }),
  ]);

  test('starts successors on the next workday after predecessors finish', () => {
    const schedule = scheduleChart(chart);
    assert.equal(startOf(schedule, 'design'), '2026-11-16');
    assert.equal(startOf(schedule, 'build'), '2026-11-23');
    assert.equal(startOf(schedule, 'launch'), '2026-11-26');
  });

  test('marks the longest chain as critical and gives the rest slack', () => {
    const schedule = scheduleChart(chart);
    assert.equal(schedule.tasks.get('design').critical, true);
    assert.equal(schedule.tasks.get('build').critical, true);
    assert.equal(schedule.tasks.get('launch').critical, true);
    assert.equal(schedule.tasks.get('docs').slack, THREE_DAYS - TWO_DAYS);
  });

  test('honours start-no-earlier-than pins', () => {
    const pinned = buildChart([buildTask({ id: 'solo', startNoEarlierThan: '2026-11-21' })]);
    assert.equal(startOf(scheduleChart(pinned), 'solo'), '2026-11-23');
  });

  test('summarises each phase span and leaves empty phases null', () => {
    const schedule = scheduleChart(chart);
    assert.equal(isoFromDay(schedule.phases.get('phase-a').start), '2026-11-16');
    assert.equal(schedule.phases.get('phase-b'), null);
  });
});
