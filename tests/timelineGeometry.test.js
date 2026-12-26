import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  barMetrics,
  bracketPath,
  labelPlacement,
  rowAtOffset,
  rowCenter,
  taskGeometry,
} from '../src/view/timeline/barGeometry.js';
import { barPalette } from '../src/view/timeline/barColors.js';
import { describeTask, taskTip } from '../src/view/timeline/taskDescription.js';
import { buildChart, buildTask } from './fixtures.js';
import { timelineContext } from './timelineFixtures.js';

const SMALL_ROW = 30;
const GREY_CHANNEL = 128;
const LARGE_ROW = 40;
const LONG_NAME = 'A task name far too long to fit inside a one week bar';
const BRACKET_LEFT = 10;
const BRACKET_TOP = 4;
const BRACKET_BOTTOM = 8;
const BRACKET_TICK = 4;

const context = timelineContext(
  buildChart([
    buildTask({ id: 'build', name: 'Build' }),
    buildTask({ id: 'ship', name: 'Ship', durationDays: 0, milestone: true, dependsOn: ['build'] }),
  ]),
);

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

describe('bar geometry', () => {
  test('spans the scheduled days with an exclusive end, centred in its row', () => {
    const span = context.schedule.tasks.get('build');
    const row = context.rows.find((candidate) => candidate.id === 'build');
    const geometry = geometryOf('build');
    assert.equal(geometry.left, context.scale.x(span.start));
    assert.equal(geometry.right, context.scale.x(span.end));
    assert.equal(geometry.centerY, rowCenter(row));
    assert.equal(geometry.point, false);
  });

  test('draws milestones as a point at their start', () => {
    const geometry = geometryOf('ship');
    assert.equal(geometry.point, true);
    assert.equal(geometry.centerX, context.scale.x(context.schedule.tasks.get('ship').start));
  });

  test('scales every size with the row height', () => {
    const small = barMetrics(SMALL_ROW);
    const large = barMetrics(LARGE_ROW);
    for (const key of Object.keys(small)) assert.ok(large[key] > small[key], key);
  });

  test('keeps the label clear of the link handle', () => {
    const sizes = barMetrics(LARGE_ROW);
    assert.ok(sizes.labelGap > sizes.linkOffset + sizes.linkHit);
  });

  test('puts the label inside when it fits and to the right otherwise', () => {
    const geometry = geometryOf('build');
    const basePixels = context.metrics.basePixels;
    const fits = labelPlacement({ text: 'Build', geometry, sizes: context.sizes, basePixels, reserve: 0 });
    const spills = labelPlacement({ text: LONG_NAME, geometry, sizes: context.sizes, basePixels, reserve: 0 });
    assert.equal(fits.inside, true);
    assert.equal(spills.inside, false);
    assert.ok(spills.x > geometry.right);
  });

  test('falls back to a plain bar when a group span is too narrow for brackets', () => {
    const path = bracketPath({
      left: BRACKET_LEFT,
      right: BRACKET_LEFT + 1,
      top: BRACKET_TOP,
      bottom: BRACKET_BOTTOM,
      tick: BRACKET_TICK,
    });
    assert.equal(path.includes('L'), false);
  });

  test('finds the row under an offset', () => {
    const [first, second] = context.rows;
    assert.equal(rowAtOffset(context.rows, first.top), first);
    assert.equal(rowAtOffset(context.rows, second.top + second.height - 1), second);
    assert.equal(rowAtOffset(context.rows, -1), null);
  });

  test('describes a task with its dates and status', () => {
    const task = context.chart.tasks[0];
    const label = describeTask({
      task,
      span: context.schedule.tasks.get(task.id),
      calendar: context.schedule.calendar,
      critical: true,
    });
    assert.match(label, /^Build, .+ to .+, Not started, Critical$/);
  });
});

describe('bar appearance', () => {
  test('picks the label ink that reads on the group colour', () => {
    assert.equal(barPalette('#1d3a8a').ink, 'light');
    assert.equal(barPalette('#f5d76e').ink, 'dark');
    assert.match(barPalette('#3a6ff7').progress, /^rgb\(\d+ \d+ \d+\)$/);
  });

  test('darkens the progress portion', () => {
    const [red, green, blue] = barPalette('#808080').progress.match(/\d+/g).map(Number);
    assert.ok(red < GREY_CHANNEL && green < GREY_CHANNEL && blue < GREY_CHANNEL);
  });

  test('describes dates and slack in the bar tip', () => {
    const tipOf = (taskId) =>
      taskTip({
        task: context.rows.find((row) => row.id === taskId).task,
        span: context.schedule.tasks.get(taskId),
        calendar: context.schedule.calendar,
      });
    assert.match(tipOf('build'), /^Build: .+ to .+, critical$/);
    assert.match(tipOf('ship'), /^Ship: milestone .+, critical$/);
  });

  test('marks parent tasks as summaries in their description', () => {
    const nested = timelineContext(
      buildChart([
        buildTask({ id: 'parent', name: 'Parent' }),
        buildTask({ id: 'child', name: 'Child', parentId: 'parent' }),
      ]),
    );
    const row = nested.rows.find((candidate) => candidate.id === 'parent');
    assert.equal(row.hasChildren, true);
    const span = nested.schedule.tasks.get('parent');
    assert.equal(span.summary, true);
    assert.match(
      describeTask({ task: row.task, span, calendar: nested.schedule.calendar, critical: false }),
      /^Parent, .+, Summary$/,
    );
  });
});
