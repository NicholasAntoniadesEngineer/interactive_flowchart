import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { taskGeometry } from '../src/view/timeline/barGeometry.js';
import { clampPoint, idsInRect, marqueeRect, taskBoxes } from '../src/view/timeline/marquee.js';
import { rowsHeight } from '../src/view/timeline/rowLayout.js';
import { buildChart, buildTask } from './fixtures.js';
import { timelineContext } from './timelineFixtures.js';

const POINT_A = { x: 40, y: 90 };
const POINT_B = { x: 10, y: 20 };
const NUDGE = 1;
const BELOW_ROWS = 400;

const chart = buildChart([
  buildTask({ id: 'design', name: 'Design' }),
  buildTask({ id: 'build', name: 'Build', dependsOn: ['design'] }),
  buildTask({ id: 'ship', name: 'Ship', durationDays: 0, milestone: true, dependsOn: ['build'] }),
]);
const context = timelineContext(chart);
const boxes = taskBoxes(context);

const geometryOf = (taskId) => {
  const row = context.rows.find((candidate) => candidate.id === taskId);
  return taskGeometry({
    task: row.task,
    span: context.schedule.tasks.get(taskId),
    row,
    scale: context.scale,
    sizes: context.sizes,
  });
};

describe('marquee selection', () => {
  test('normalises a rectangle dragged in any direction', () => {
    assert.deepEqual(marqueeRect(POINT_A, POINT_B), { left: 10, right: 40, top: 20, bottom: 90 });
  });

  test('has one box per visible task row', () => {
    assert.deepEqual(
      boxes.map((box) => box.id),
      ['design', 'build', 'ship'],
    );
  });

  test('selects bars the rectangle touches', () => {
    const design = geometryOf('design');
    const build = geometryOf('build');
    const rect = marqueeRect(
      { x: design.right - NUDGE, y: design.centerY },
      { x: build.left + NUDGE, y: build.centerY },
    );
    assert.deepEqual(idsInRect(rect, boxes), ['design', 'build']);
  });

  test('skips bars outside the rectangle', () => {
    const design = geometryOf('design');
    const rect = marqueeRect(
      { x: design.right + NUDGE, y: design.top },
      { x: design.right + NUDGE + NUDGE, y: design.top + design.height },
    );
    assert.deepEqual(idsInRect(rect, boxes), []);
  });

  test('includes a milestone the rectangle crosses', () => {
    const ship = geometryOf('ship');
    const rect = marqueeRect({ x: ship.centerX, y: ship.centerY }, { x: ship.centerX, y: ship.centerY });
    assert.deepEqual(idsInRect(rect, boxes), ['ship']);
  });

  test('clamps a press below the rows to the canvas edge', () => {
    const bounds = { width: context.scale.width, height: rowsHeight(context.rows) };
    const below = { x: -NUDGE, y: bounds.height + BELOW_ROWS };
    assert.deepEqual(clampPoint(below, bounds), { x: 0, y: bounds.height });
  });

  test('selects bars from a rectangle started below the rows', () => {
    const bounds = { width: context.scale.width, height: rowsHeight(context.rows) };
    const build = geometryOf('build');
    const start = clampPoint({ x: build.left + NUDGE, y: bounds.height + BELOW_ROWS }, bounds);
    const rect = marqueeRect(start, { x: build.left + NUDGE, y: build.centerY });
    assert.deepEqual(idsInRect(rect, boxes), ['build']);
  });
});
