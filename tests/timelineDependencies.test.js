import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dependencyLinks } from '../src/view/timeline/dependencyModel.js';
import {
  autoRoute,
  canBend,
  dragHandle,
  dragSegment,
  handleAt,
  insertRoutePoint,
  removeRoutePoint,
  routeDependency,
  routeHandles,
  pathLines,
  segmentAt,
  simplifyRoute,
  snapTo,
} from '../src/view/timeline/dependencyRoute.js';
import { buildChart, buildTask } from './fixtures.js';
import { timelineContext } from './timelineFixtures.js';

const chart = buildChart([
  buildTask({ id: 'design', name: 'Design' }),
  buildTask({ id: 'build', name: 'Build', dependsOn: ['design'] }),
  buildTask({ id: 'docs', name: 'Docs', phaseId: 'phase-b', durationDays: 1, dependsOn: ['design'] }),
]);

const linksFor = (options) => dependencyLinks(timelineContext(chart, options));

describe('dependency links', () => {
  test('runs from the predecessor end to the successor start', () => {
    const context = timelineContext(chart);
    const [link] = dependencyLinks(context).filter((candidate) => candidate.successorId === 'build');
    const from = context.scale.x(context.schedule.tasks.get('design').end);
    const to = context.scale.x(context.schedule.tasks.get('build').start);
    assert.ok(link.path.startsWith(`M ${from} `));
    assert.ok(link.path.endsWith(`H ${to}`));
  });

  test('marks links critical only when both ends are critical and critical is shown', () => {
    const critical = new Map(linksFor().map((link) => [link.successorId, link.critical]));
    assert.deepEqual(Object.fromEntries(critical), { build: true, docs: false });
    assert.ok(linksFor({ showCritical: false }).every((link) => !link.critical));
  });

  test('skips links into collapsed groups', () => {
    const links = linksFor({ collapsed: new Set(['phase-b']) });
    assert.deepEqual(
      links.map((link) => link.successorId),
      ['build'],
    );
  });
});

describe('routed links', () => {
  const STUB = 10;
  const FROM = 100;
  const TO = 300;
  const DAY = 10;
  const ROW_GAP = 40;
  const HALF = 0.5;
  const QUARTER = 0.25;
  const RADIUS = 4;
  const TEN_DAYS = 10;
  const FIVE_DAYS = 5;
  const ONE_DAY = 1;
  const NINETEEN_DAYS = 19;
  const geometry = { fromX: FROM, fromY: 0, toX: TO, toY: ROW_GAP, stub: STUB, laneOffset: STUB, dayWidth: DAY };

  test('with no points the line turns at the exit stub', () => {
    assert.deepEqual(autoRoute(geometry), [{ x: ONE_DAY, y: 1 }]);
    assert.equal(routeDependency(geometry), 'M 100 0 H 110 V 40 H 300');
  });

  test('points sit a number of days after the earlier task and a share of the way between the rows', () => {
    const points = [{ x: TEN_DAYS, y: HALF }];
    assert.equal(routeDependency(geometry, points), 'M 100 0 H 200 V 20 H 290 V 40 H 300');
    assert.deepEqual(routeHandles(geometry, points), [{ x: 200, y: 20 }]);
  });

  test('a line can run above, below and behind its tasks', () => {
    const points = [{ x: ONE_DAY, y: -HALF }, { x: -FIVE_DAYS, y: 1 + HALF }];
    assert.equal(routeDependency(geometry, points), 'M 100 0 H 110 V -20 H 50 V 60 H 290 V 40 H 300');
  });

  test('a link whose task starts too soon gets a lane route it can edit', () => {
    const short = { ...geometry, toX: FROM + STUB };
    assert.equal(canBend(short), false);
    const points = autoRoute(short);
    assert.deepEqual(points, [{ x: ONE_DAY, y: QUARTER }, { x: 0, y: 1 }]);
    assert.equal(routeDependency(short), 'M 100 0 H 110 V 10 H 100 V 40 H 110');
    assert.equal(routeDependency(short, points), routeDependency(short));
  });

  test('adding a point keeps the line where it is', () => {
    const points = autoRoute(geometry);
    const onVertical = insertRoutePoint(geometry, points, { x: FROM + STUB, y: ROW_GAP * HALF });
    assert.deepEqual(onVertical, [{ x: ONE_DAY, y: HALF }, { x: ONE_DAY, y: 1 }]);
    assert.equal(routeDependency(geometry, onVertical), routeDependency(geometry, points));
    const onLast = insertRoutePoint(geometry, points, { x: 200, y: ROW_GAP });
    assert.deepEqual(onLast, [{ x: ONE_DAY, y: 1 }, { x: TEN_DAYS, y: 1 }]);
  });

  test('dragging a vertical line moves it across, a horizontal one moves it up or down', () => {
    const points = [{ x: ONE_DAY, y: HALF }, { x: ONE_DAY, y: 1 }];
    const vertical = segmentAt(geometry, points, { x: FROM + STUB, y: ROW_GAP - RADIUS });
    assert.deepEqual(dragSegment(geometry, points, vertical, { x: 200, y: 0 }), [{ x: ONE_DAY, y: HALF }, { x: TEN_DAYS, y: 1 }]);
    const stepped = [{ x: TEN_DAYS, y: HALF }];
    const horizontal = segmentAt(geometry, stepped, { x: 250, y: ROW_GAP * HALF });
    assert.deepEqual(dragSegment(geometry, stepped, horizontal, { x: 0, y: -ROW_GAP }), [{ x: TEN_DAYS, y: -1 }]);
  });

  test('the stubs at each end do not move', () => {
    const exit = segmentAt(geometry, [{ x: TEN_DAYS, y: 1 }], { x: FROM + RADIUS, y: 0 });
    assert.equal(exit.pointIndex, null);
    assert.deepEqual(dragSegment(geometry, [{ x: TEN_DAYS, y: 1 }], exit, { x: 0, y: ROW_GAP }), [{ x: TEN_DAYS, y: 1 }]);
  });

  test('a point can be grabbed and dragged on both axes', () => {
    const points = [{ x: TEN_DAYS, y: HALF }];
    assert.equal(handleAt(geometry, points, { x: 201, y: 20 }, RADIUS), 0);
    assert.equal(handleAt(geometry, points, { x: TO, y: 0 }, RADIUS), null);
    assert.deepEqual(dragHandle(geometry, points, 0, { x: 150, y: 10 }), [{ x: FIVE_DAYS, y: QUARTER }]);
  });

  test('removing points and tidying straight runs', () => {
    assert.equal(removeRoutePoint(geometry, [{ x: TEN_DAYS, y: HALF }], 0), null);
    assert.deepEqual(removeRoutePoint(geometry, [{ x: FIVE_DAYS, y: HALF }, { x: TEN_DAYS, y: 1 }], 0), [{ x: TEN_DAYS, y: 1 }]);
    assert.deepEqual(simplifyRoute(geometry, [{ x: ONE_DAY, y: HALF }, { x: ONE_DAY, y: 1 }]), [{ x: ONE_DAY, y: 1 }]);
    assert.deepEqual(simplifyRoute(geometry, [{ x: FIVE_DAYS, y: 0 }, { x: TEN_DAYS, y: 1 }]), [{ x: TEN_DAYS, y: 1 }]);
    assert.deepEqual(simplifyRoute(geometry, [{ x: FIVE_DAYS, y: 0 }]), [{ x: NINETEEN_DAYS, y: 1 }]);
  });

  test('reads the vertical and horizontal lines of a drawn link for snapping', () => {
    assert.deepEqual(pathLines(routeDependency(geometry)), { xs: [FROM + STUB], ys: [0, ROW_GAP] });
    assert.deepEqual(pathLines('M 1 2 H 1 V 2'), { xs: [], ys: [] });
  });

  test('snaps to the nearest line within reach and leaves others alone', () => {
    const SNAP = 5;
    const LINE = 110;
    const OTHER = 104;
    const NEAR_LINE = 108;
    const NEAR_OTHER = 106;
    const OUT_OF_REACH = 120;
    assert.equal(snapTo(NEAR_LINE, [LINE, OTHER], SNAP), LINE);
    assert.equal(snapTo(NEAR_OTHER, [LINE, OTHER], SNAP), OTHER);
    assert.equal(snapTo(OUT_OF_REACH, [LINE], SNAP), OUT_OF_REACH);
  });
});
