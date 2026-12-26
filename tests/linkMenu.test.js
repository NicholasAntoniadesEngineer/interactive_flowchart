import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { checkMenuGroups } from '../src/view/contextMenu.js';
import { scheduleChart } from '../src/domain/schedule.js';
import { buildRows } from '../src/view/timeline/rowLayout.js';
import { createTimeScale } from '../src/view/timeline/timeScale.js';
import { barMetrics } from '../src/view/timeline/barGeometry.js';
import { linkGeometry } from '../src/view/timeline/dependencyModel.js';
import { routeHandles } from '../src/view/timeline/dependencyRoute.js';
import { linkMenuGroups } from '../src/view/timeline/linkMenu.js';
import { buildChart, buildTask } from './fixtures.js';

const ROW_HEIGHT = 34;
const HALF = 0.5;
const POINTS_AFTER_ADD = 2;
const LINK = Object.freeze({ predecessorId: 'a', successorId: 'b' });

const viewModelOf = (chart) => {
  const schedule = scheduleChart(chart);
  return {
    chart,
    schedule,
    rows: buildRows(chart, new Set(), ROW_HEIGHT),
    scale: createTimeScale({ projectStart: schedule.projectStart, projectEnd: schedule.projectEnd, zoomId: 'day', pixelsPerDay: null }),
  };
};

const chartWith = (linkBends = {}, gap = ['a']) =>
  buildChart(
    [
      buildTask({ id: 'a', name: 'Survey' }),
      buildTask({ id: 'b', name: 'Build', dependsOn: gap }),
    ],
    { linkBends },
  );

const recorder = () => {
  const calls = [];
  return {
    calls,
    actions: { edit: (label, transform) => calls.push([label, transform]) },
    removeLink: () => calls.push(['remove-link']),
  };
};

const menuFor = (chart, pointerAt) => {
  const viewModel = viewModelOf(chart);
  const sizes = barMetrics(ROW_HEIGHT);
  const geometry = linkGeometry({ ...viewModel, sizes }, LINK.predecessorId, LINK.successorId);
  const deps = recorder();
  const groups = linkMenuGroups({ viewModel, sizes, link: LINK, pointer: pointerAt(geometry), ...deps });
  return { groups, deps, chart };
};

const idsOf = (groups) => groups.map((group) => group.map((item) => item.id));

const itemOf = (groups, id) => groups.flat().find((item) => item.id === id);

describe('link menu', () => {
  test('offers a bend point and link removal on a plain link', () => {
    const { groups, deps, chart } = menuFor(chartWith(), (geometry) => ({ x: geometry.fromX + geometry.stub, y: (geometry.fromY + geometry.toY) * HALF }));
    assert.deepEqual(idsOf(groups), [['add-point'], ['remove-link']]);
    assert.equal(checkMenuGroups(groups), groups);
    itemOf(groups, 'add-point').run();
    const [[label, transform]] = deps.calls;
    assert.equal(label, 'Add bend point');
    assert.equal(transform(chart).linkBends.b.a.length, POINTS_AFTER_ADD);
    itemOf(groups, 'remove-link').run();
    assert.deepEqual(deps.calls.at(-1), ['remove-link']);
  });

  test('on a point offers removing it and resetting the route', () => {
    const points = [{ x: HALF, y: HALF }];
    const chart = chartWith({ b: { a: points } });
    const sizes = barMetrics(ROW_HEIGHT);
    const { groups, deps } = menuFor(chart, (geometry) => routeHandles(geometry, points)[0]);
    assert.ok(sizes.routeHandleHit > 0);
    assert.deepEqual(idsOf(groups), [['remove-point', 'reset-route'], ['remove-link']]);
    itemOf(groups, 'remove-point').run();
    assert.deepEqual(deps.calls[0][1](chart).linkBends, {});
    itemOf(groups, 'reset-route').run();
    assert.deepEqual(deps.calls[1][1](chart).linkBends, {});
  });
});
