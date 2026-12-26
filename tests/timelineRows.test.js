import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { barMetrics } from '../src/view/timeline/barGeometry.js';
import { buildRows, groupSpans, revealScrollTop } from '../src/view/timeline/rowLayout.js';
import { buildChart, buildTask } from './fixtures.js';

const ROW_HEIGHT = 34;
const HEADER_HEIGHT = 48;
const VIEWPORT = 300;
const SHEET = 120;
const FAR_ROW = 9;
const NEAR_ROW = 2;
const SCROLLED = 200;

const rowAt = (index) => ({ top: index * ROW_HEIGHT, height: ROW_HEIGHT });

const reveal = (row, { scrollTop = 0, paddingEnd = 0 } = {}) =>
  revealScrollTop({ row, scrollTop, viewportHeight: VIEWPORT, headerHeight: HEADER_HEIGHT, paddingEnd });

describe('row reveal', () => {
  test('leaves a visible row where it is', () => {
    assert.equal(reveal(rowAt(NEAR_ROW)), 0);
  });

  test('scrolls up to a row above the view', () => {
    assert.equal(reveal(rowAt(1), { scrollTop: SCROLLED }), ROW_HEIGHT);
  });

  test('scrolls a row below the view to the bottom edge', () => {
    const row = rowAt(FAR_ROW);
    assert.equal(reveal(row), HEADER_HEIGHT + row.top + row.height - VIEWPORT);
  });

  test('keeps a row clear of the bottom sheet', () => {
    const row = rowAt(NEAR_ROW + NEAR_ROW);
    const target = reveal(row, { paddingEnd: SHEET });
    assert.equal(HEADER_HEIGHT + row.top + row.height - target, VIEWPORT - SHEET);
  });

  test('shows the top of a row taller than the free space', () => {
    const row = rowAt(FAR_ROW);
    assert.equal(reveal(row, { paddingEnd: VIEWPORT }), row.top);
  });
});

describe('group spans', () => {
  const chart = buildChart([
    buildTask({ id: 'design', name: 'Design' }),
    buildTask({ id: 'build', name: 'Build' }),
    buildTask({ id: 'review', name: 'Review', phaseId: 'phase-b' }),
  ]);
  const rows = buildRows(chart, new Set(), ROW_HEIGHT);

  test('cover each group row and its tasks', () => {
    const spans = groupSpans(rows);
    assert.equal(spans.length, chart.phases.length);
    assert.equal(spans[0].top, 0);
    assert.deepEqual(
      spans.map((span) => span.height),
      [rows[0].height + rows[0].height + rows[0].height, rows[0].height + rows[0].height],
    );
    assert.equal(spans[1].top, spans[0].height);
  });

  test('cover only the group row when it is collapsed', () => {
    const collapsed = buildRows(chart, new Set([chart.phases[0].id]), ROW_HEIGHT);
    assert.equal(groupSpans(collapsed)[0].height, ROW_HEIGHT);
  });
});

describe('touch bar metrics', () => {
  const fine = barMetrics(ROW_HEIGHT);
  const coarse = barMetrics(ROW_HEIGHT, { coarse: true });

  test('widen the resize and link handles', () => {
    assert.ok(coarse.resizeHandle > fine.resizeHandle);
    assert.ok(coarse.linkHit > fine.linkHit);
  });

  test('keep the link handle clear of the bar end', () => {
    assert.ok(coarse.linkOffset - coarse.linkHit > 0);
  });

  test('keep the label clear of the link handle', () => {
    assert.ok(coarse.labelGap > coarse.linkOffset + coarse.linkDot);
  });

  test('keep bar shapes the same', () => {
    assert.equal(coarse.barHeight, fine.barHeight);
    assert.equal(coarse.milestoneSize, fine.milestoneSize);
  });
});
