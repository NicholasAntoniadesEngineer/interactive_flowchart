import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dayFromIso, weekdayCalendar } from '../src/domain/calendar.js';
import { MAX_DURATION } from '../src/domain/chart.js';
import { shiftTasks } from '../src/domain/bulkEdits.js';
import { scheduleChart } from '../src/domain/schedule.js';
import {
  DRAG_THRESHOLD,
  MINIMUM_DURATION,
  EDGE_SCROLL_STEP_PX,
  EDGE_SCROLL_ZONE_PX,
  dayShift,
  exceedsThreshold,
  AXIS_DECISION_PX,
  axisDecided,
  isVerticalDrag,
  resizedDuration,
  verticalScrollStep,
} from '../src/view/timeline/dragMath.js';
import { moveLabel, moveTargets, planMove } from '../src/view/timeline/multiMove.js';
import { buildChart, buildTask } from './fixtures.js';

const PIXELS_PER_DAY = 10;
const FIVE_DAYS = 5;
const TWO_DAYS = 2;
const THREE_DAYS = 3;
const SEVEN_DAYS = 7;
const NEARLY_HALF = 0.4;
const MONDAY = dayFromIso('2026-11-16');
const LATER_MONDAY = dayFromIso('2026-11-30');
const HUGE_SHIFT = MAX_DURATION * SEVEN_DAYS * PIXELS_PER_DAY;

const startOf = (schedule, taskId) => schedule.tasks.get(taskId).start;

describe('drag maths', () => {
  test('waits for the threshold before dragging', () => {
    assert.equal(exceedsThreshold(DRAG_THRESHOLD - 1, 0), false);
    assert.equal(exceedsThreshold(DRAG_THRESHOLD, 0), true);
  });

  test('ignores movement under half a day', () => {
    assert.equal(dayShift(-PIXELS_PER_DAY * NEARLY_HALF, PIXELS_PER_DAY), 0);
    assert.equal(dayShift(PIXELS_PER_DAY * TWO_DAYS, PIXELS_PER_DAY), TWO_DAYS);
  });

  test('resizes in workdays across a weekend', () => {
    const duration = resizedDuration({
      start: MONDAY,
      end: MONDAY + FIVE_DAYS,
      deltaX: (TWO_DAYS + TWO_DAYS) * PIXELS_PER_DAY,
      pixelsPerDay: PIXELS_PER_DAY,
      calendar: weekdayCalendar,
    });
    assert.equal(duration, FIVE_DAYS + TWO_DAYS);
  });

  test('keeps a resize between one workday and the duration limit', () => {
    const resize = (deltaX) =>
      resizedDuration({
        start: MONDAY,
        end: MONDAY + FIVE_DAYS,
        deltaX,
        pixelsPerDay: PIXELS_PER_DAY,
        calendar: weekdayCalendar,
      });
    assert.equal(resize(-FIVE_DAYS * PIXELS_PER_DAY * TWO_DAYS), MINIMUM_DURATION);
    assert.equal(resize(HUGE_SHIFT), MAX_DURATION);
  });
});

describe('multi-task move', () => {
  const chart = buildChart(
    [
      buildTask({ id: 'design', name: 'Design' }),
      buildTask({ id: 'build', name: 'Build', dependsOn: ['design'] }),
      buildTask({ id: 'docs', name: 'Docs', phaseId: 'phase-b', startNoEarlierThan: '2026-11-30' }),
      buildTask({ id: 'release', name: 'Release', phaseId: 'phase-b' }),
      buildTask({ id: 'notes', name: 'Notes', phaseId: 'phase-b', parentId: 'release' }),
      buildTask({ id: 'video', name: 'Video', phaseId: 'phase-b', parentId: 'release', durationDays: TWO_DAYS }),
    ],
  );
  const schedule = scheduleChart(chart);

  test('moves every selected task by the same delta in one edit', () => {
    const plan = planMove({ chart, schedule, taskIds: ['design', 'docs'], dayDelta: SEVEN_DAYS });
    assert.equal(plan.dayDelta, SEVEN_DAYS);
    assert.equal(startOf(plan.schedule, 'design'), MONDAY + SEVEN_DAYS);
    assert.equal(startOf(plan.schedule, 'docs'), LATER_MONDAY + SEVEN_DAYS);
    assert.ok(plan.moved);
    assert.deepEqual(new Set(plan.shiftedIds), new Set(['design', 'build', 'docs']));
    const committed = scheduleChart(shiftTasks(chart, plan.shiftIds, plan.dayDelta));
    assert.equal(startOf(committed, 'docs'), startOf(plan.schedule, 'docs'));
  });

  test('expands a summary to its leaves', () => {
    assert.deepEqual(moveTargets(chart, ['release', 'notes']).leafIds.toSorted(), ['notes', 'video']);
    const plan = planMove({ chart, schedule, taskIds: ['release'], dayDelta: SEVEN_DAYS });
    assert.equal(startOf(plan.schedule, 'release'), MONDAY + SEVEN_DAYS);
    assert.equal(startOf(plan.schedule, 'video'), MONDAY + SEVEN_DAYS);
  });

  test('stops a linked task at the earliest start its links allow', () => {
    const plan = planMove({ chart, schedule, taskIds: ['build'], dayDelta: -THREE_DAYS });
    assert.equal(plan.dayDelta, 0);
    assert.equal(plan.limited, true);
    assert.equal(plan.moved, false);
    assert.equal(startOf(plan.schedule, 'build'), startOf(schedule, 'build'));
  });

  test('clamps the whole group to the most constrained task', () => {
    const late = shiftTasks(chart, ['build', 'docs'], SEVEN_DAYS);
    const lateSchedule = scheduleChart(late);
    const plan = planMove({ chart: late, schedule: lateSchedule, taskIds: ['build', 'docs'], dayDelta: -SEVEN_DAYS - SEVEN_DAYS });
    assert.equal(plan.dayDelta, -SEVEN_DAYS);
    assert.equal(startOf(plan.schedule, 'build'), startOf(schedule, 'build'));
    assert.equal(startOf(plan.schedule, 'docs'), LATER_MONDAY);
  });

  test('moves a linked chain together when both ends are selected', () => {
    const late = shiftTasks(chart, ['design'], SEVEN_DAYS);
    const lateSchedule = scheduleChart(late);
    const plan = planMove({ chart: late, schedule: lateSchedule, taskIds: ['design', 'build'], dayDelta: -SEVEN_DAYS });
    assert.equal(plan.dayDelta, -SEVEN_DAYS);
    assert.equal(startOf(plan.schedule, 'design'), MONDAY);
  });

  test('snaps a weekend drop forward to the next workday', () => {
    const plan = planMove({ chart, schedule, taskIds: ['design'], dayDelta: FIVE_DAYS });
    assert.equal(startOf(plan.schedule, 'design'), MONDAY + SEVEN_DAYS);
  });

  test('names the edit by task count', () => {
    assert.equal(moveLabel(1), 'Move task');
    assert.equal(moveLabel(THREE_DAYS), 'Move 3 tasks');
  });
});

describe('drag direction and vertical auto-scroll', () => {
  const SMALL = 3;
  const LARGE = 12;
  const NEAR = 6;
  const TOP = 100;
  const BOTTOM = 700;

  test('a clearly vertical drag reorders; a diagonal or horizontal one keeps dates', () => {
    const WOBBLE_X = 2;
    const WOBBLE_Y = 5;
    assert.equal(isVerticalDrag(SMALL, LARGE), true);
    assert.equal(isVerticalDrag(-SMALL, -LARGE), true);
    assert.equal(isVerticalDrag(LARGE, SMALL), false);
    assert.equal(isVerticalDrag(LARGE, LARGE), false);
    assert.equal(axisDecided(WOBBLE_X, WOBBLE_Y), false);
    assert.equal(axisDecided(AXIS_DECISION_PX, 0), true);
    assert.equal(axisDecided(DRAG_THRESHOLD, 0), true);
    assert.equal(axisDecided(DRAG_THRESHOLD, DRAG_THRESHOLD), false);
  });

  test('scrolls only inside the edge zones of the rows area', () => {
    assert.equal(verticalScrollStep({ y: TOP + NEAR, start: TOP, end: BOTTOM }), -EDGE_SCROLL_STEP_PX);
    assert.equal(verticalScrollStep({ y: BOTTOM - NEAR, start: TOP, end: BOTTOM }), EDGE_SCROLL_STEP_PX);
    assert.equal(verticalScrollStep({ y: TOP + EDGE_SCROLL_ZONE_PX, start: TOP, end: BOTTOM }), 0);
  });
});
