import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  REGULAR_LAYOUT,
  barMetrics,
  compactHandleBox,
  compactLayout,
  gripBox,
  half,
  hitBox,
  isResizable,
  regularHandleBox,
  taskGeometry,
} from '../src/view/timeline/barGeometry.js';
import { linkLayers } from '../src/view/timeline/dependencyModel.js';
import {
  EDGE_END,
  EDGE_HIDDEN,
  EDGE_LEAD,
  EDGE_START,
  EDGE_TRAIL,
  READABLE_TARGETS,
  edgeLabelLayout,
  isPinnedPlacement,
  labelLeadEnd,
  labelOffset,
} from '../src/view/timeline/edgeLabels.js';
import { barHandle } from '../src/view/timeline/taskBars.js';
import { buildChart, buildTask } from './fixtures.js';
import { timelineContext } from './timelineFixtures.js';

const TOUCH = 44;
const ROW_HEIGHT = 48;
const ROOM = 44;
const VISIBLE_START = 100;
const VISIBLE_END = 400;
const BAR_START = 250;
const NARROW_WIDTH = 10;
const WIDE_WIDTH = 120;
const LEFT = 200;
const CENTER_Y = 24;
const BAR_HEIGHT = 28;

const geometryOf = (left, width) =>
  Object.freeze({
    point: false,
    left,
    right: left + width,
    width,
    centerX: left + half(width),
    centerY: CENTER_Y,
    top: CENTER_Y - half(BAR_HEIGHT),
    height: BAR_HEIGHT,
  });

const ROW = Object.freeze({ top: 0, height: ROW_HEIGHT });
const SIZES = barMetrics(ROW_HEIGHT, { compact: true });

const LABEL = Object.freeze({ trail: 90, chip: 110 });
const LONG_LABEL = Object.freeze({ trail: 400, chip: 420 });
const READABLE = ROOM * READABLE_TARGETS;

const layoutAt = ({ offset, barStart, leadEnd = barStart, widths = LABEL, edited = false }) =>
  edgeLabelLayout({
    offset,
    leadEnd,
    barStart,
    widths,
    room: ROOM,
    edited,
    visibleStart: VISIBLE_START,
    visibleEnd: VISIBLE_END,
  });

describe('phone bar labels', () => {
  test('trail the bar while the whole name fits on screen', () => {
    const layout = layoutAt({ offset: VISIBLE_END - LABEL.trail, barStart: VISIBLE_START });
    assert.deepEqual(layout, { placement: EDGE_TRAIL, cap: null });
  });

  test('pin to the leading edge once the bar has scrolled off before it', () => {
    assert.equal(layoutAt({ offset: VISIBLE_START - 1, barStart: 0 }).placement, EDGE_START);
  });

  test('pin to the trailing edge while the bar is off screen after it', () => {
    const layout = layoutAt({ offset: VISIBLE_END + WIDE_WIDTH, barStart: VISIBLE_END });
    assert.deepEqual(layout, { placement: EDGE_END, cap: null });
  });

  test('sit before the bar when the name does not fit after it but fits before it', () => {
    const layout = layoutAt({ offset: VISIBLE_END - ROOM, barStart: BAR_START });
    assert.deepEqual(layout, { placement: EDGE_LEAD, cap: null });
  });

  test('cut the name on the roomier side when it fits on neither', () => {
    const trail = layoutAt({ offset: BAR_START, barStart: VISIBLE_START + 1, widths: LONG_LABEL });
    assert.deepEqual(trail, { placement: EDGE_TRAIL, cap: VISIBLE_END - BAR_START });
    const lead = layoutAt({ offset: VISIBLE_END - ROOM, barStart: BAR_START, widths: LONG_LABEL });
    assert.deepEqual(lead, { placement: EDGE_LEAD, cap: BAR_START - VISIBLE_START });
  });

  test('pin a chip over a wide bar when neither side leaves a readable width', () => {
    const offset = VISIBLE_END - READABLE + 1;
    const barStart = VISIBLE_START + READABLE - 1;
    assert.deepEqual(layoutAt({ offset, barStart, widths: LONG_LABEL }), { placement: EDGE_END, cap: null });
  });

  test('hide the label of the task in the editor rather than cover its bar', () => {
    const offset = VISIBLE_END - READABLE + 1;
    const barStart = VISIBLE_START + READABLE - 1;
    assert.equal(layoutAt({ offset, barStart, widths: LONG_LABEL, edited: true }).placement, EDGE_HIDDEN);
    assert.equal(layoutAt({ offset: VISIBLE_START - 1, barStart: 0, edited: true }).placement, EDGE_START);
  });

  test('scroll only for the chips pinned to a screen edge', () => {
    assert.equal(isPinnedPlacement(EDGE_START), true);
    assert.equal(isPinnedPlacement(EDGE_END), true);
    assert.equal(isPinnedPlacement(EDGE_LEAD), false);
    assert.equal(isPinnedPlacement(EDGE_TRAIL), false);
  });

  test('start after the gap, or after the resize handle when it reaches further', () => {
    const geometry = geometryOf(LEFT, WIDE_WIDTH);
    assert.equal(labelOffset({ geometry, sizes: SIZES, handle: null }), geometry.right + SIZES.labelGap);
    const handle = compactHandleBox({ geometry, row: ROW, width: TOUCH });
    assert.equal(labelOffset({ geometry, sizes: SIZES, handle }), handle.x + handle.width);
  });

  test('end a leading label clear of the arrow into the bar', () => {
    const geometry = geometryOf(LEFT, WIDE_WIDTH);
    assert.equal(labelLeadEnd({ geometry, sizes: SIZES }), LEFT - SIZES.dependencyStub);
  });
});

describe('phone bar hit areas', () => {
  test('widen a narrow bar to a touch target and fill the row', () => {
    const geometry = geometryOf(LEFT, NARROW_WIDTH);
    const box = hitBox({ geometry, row: ROW, minimum: TOUCH });
    assert.equal(box.width, TOUCH);
    assert.equal(box.x + half(box.width), geometry.centerX);
    assert.deepEqual([box.y, box.height], [ROW.top, ROW.height]);
  });

  test('keep a wide bar at its own width', () => {
    const geometry = geometryOf(LEFT, WIDE_WIDTH);
    assert.equal(hitBox({ geometry, row: ROW, minimum: TOUCH }).width, WIDE_WIDTH);
  });

  test('give the resize handle a full touch target that reaches at most half into the bar', () => {
    const narrow = geometryOf(LEFT, NARROW_WIDTH);
    const box = compactHandleBox({ geometry: narrow, row: ROW, width: TOUCH });
    assert.equal(box.width, TOUCH);
    assert.equal(box.x, narrow.right - half(NARROW_WIDTH));
    assert.equal(box.height, ROW.height);
    const wide = geometryOf(LEFT, WIDE_WIDTH);
    assert.equal(compactHandleBox({ geometry: wide, row: ROW, width: TOUCH }).x, wide.right - half(TOUCH));
  });

  test('centre the grip on the bar end', () => {
    const geometry = geometryOf(LEFT, WIDE_WIDTH);
    const box = gripBox({ geometry, sizes: SIZES });
    assert.equal(box.x + half(box.width), geometry.right);
    assert.equal(box.y + half(box.height), geometry.centerY);
  });

  test('centre the desktop handle on the bar end, clear of the link handle', () => {
    const geometry = geometryOf(LEFT, WIDE_WIDTH);
    const sizes = barMetrics(ROW_HEIGHT);
    const box = regularHandleBox({ geometry, sizes });
    assert.equal(box.x + half(box.width), geometry.right);
    assert.equal(box.width, sizes.resizeHandle);
    assert.ok(box.x + box.width <= geometry.right + sizes.linkOffset - sizes.linkHit);
    assert.equal(box.height, geometry.height);
  });

  test('keep most of a short bar movable', () => {
    const SHORT_WIDTH = 6;
    const geometry = geometryOf(LEFT, SHORT_WIDTH);
    const box = regularHandleBox({ geometry, sizes: barMetrics(ROW_HEIGHT) });
    assert.equal(box.x, geometry.right - half(SHORT_WIDTH));
  });

  test('offer the handle only on the selected bar on a phone', () => {
    const context = timelineContext(buildChart([buildTask({ id: 'build' })]));
    const row = context.rows.find((candidate) => candidate.id === 'build');
    const span = context.schedule.tasks.get('build');
    const geometry = taskGeometry({ task: row.task, span, row, scale: context.scale, sizes: context.sizes });
    const handleFor = (layout, selected) => barHandle({ geometry, span, row, sizes: context.sizes, layout, selected });
    assert.equal(handleFor(compactLayout(TOUCH), false), null);
    assert.equal(handleFor(compactLayout(TOUCH), true).width, TOUCH);
    assert.ok(handleFor(REGULAR_LAYOUT, false));
    assert.equal(isResizable(geometry, span), true);
    assert.equal(isResizable({ ...geometry, point: true }, span), false);
    assert.equal(isResizable(geometry, { ...span, summary: true }), false);
  });

  test('bring phone labels closer to the bar than desktop labels', () => {
    assert.ok(barMetrics(ROW_HEIGHT, { compact: true }).labelGap < barMetrics(ROW_HEIGHT).labelGap);
  });
});

describe('phone dependency layers', () => {
  const link = (predecessorId, successorId, critical) => ({ predecessorId, successorId, critical });
  const links = [link('a', 'b', true), link('b', 'c', false), link('c', 'd', false), link('d', 'e', true)];

  test('draw every link under the bars on larger screens', () => {
    const layers = linkLayers(links, { compact: false, focusIds: new Set(['b']) });
    assert.deepEqual(layers.under, links);
    assert.deepEqual(layers.over, []);
  });

  test('draw only critical links when nothing is selected on a phone', () => {
    const layers = linkLayers(links, { compact: true, focusIds: new Set() });
    assert.deepEqual(layers.under, [links[0], links[3]]);
    assert.deepEqual(layers.over, []);
  });

  test('draw the selected task links above the bars on a phone', () => {
    const layers = linkLayers(links, { compact: true, focusIds: new Set(['c']) });
    assert.deepEqual(layers.over, [links[1], links[2]]);
    assert.deepEqual(layers.under, [links[0], links[3]]);
  });
});
