import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  ChartFormatError,
  parseChart,
  parseChartText,
  serializeChart,
} from '../src/domain/chartSchema.js';
import {
  CHART_VERSION,
  GAP_ROWS_MAX,
  GAP_ROWS_MIN,
  GROUP_GAPS_VERSION,
  LINK_BENDS_VERSION,
  PREVIOUS_CHART_VERSION,
  ROUTE_POINTS_VERSION,
} from '../src/domain/chart.js';
import { buildChart, buildTask } from './fixtures.js';

const validChart = () =>
  buildChart([buildTask({ id: 'a' }), buildTask({ id: 'b', dependsOn: ['a'] })]);

describe('chart schema', () => {
  test('round-trips through serialization', () => {
    const chart = validChart();
    assert.deepEqual(parseChartText(serializeChart(chart)), chart);
  });

  test('rejects unknown and missing keys', () => {
    const { owner, ...missingOwner } = buildTask({ id: 'a' });
    assert.equal(typeof owner, 'string');
    assert.throws(() => parseChart(buildChart([missingOwner])), /missing owner/);
    assert.throws(() => parseChart({ ...validChart(), extra: true }), /unknown extra/);
  });

  test('rejects dangling dependencies and cycles', () => {
    assert.throws(
      () => parseChart(buildChart([buildTask({ id: 'a', dependsOn: ['ghost'] })])),
      /no task "ghost"/,
    );
    assert.throws(
      () =>
        parseChart(
          buildChart([
            buildTask({ id: 'a', dependsOn: ['b'] }),
            buildTask({ id: 'b', dependsOn: ['a'] }),
          ]),
        ),
      /cycle/,
    );
  });

  test('rejects milestones with a duration', () => {
    assert.throws(
      () => parseChart(buildChart([buildTask({ id: 'a', milestone: true })])),
      ChartFormatError,
    );
  });

  test('reports invalid JSON as a format error', () => {
    assert.throws(() => parseChartText('{'), ChartFormatError);
  });
});

describe('link bends in the chart file', () => {
  const HALF = 0.5;
  const TOO_FAR = 4000;
  const GAP_DAYS = 5;
  const HALF_BEND = [{ x: HALF, y: 1 }];
  const STEPPED = [{ x: HALF, y: -HALF }, { x: -1, y: 1 + HALF }];
  const gappedChart = () =>
    buildChart([buildTask({ id: 'a' }), buildTask({ id: 'b', dependsOn: ['a'], startNoEarlierThan: '2026-11-26' })]);

  test('keeps a route and writes routes in a stable order', () => {
    const chart = { ...validChart(), linkBends: { b: { a: STEPPED } } };
    const text = serializeChart(chart);
    assert.deepEqual(parseChartText(text).linkBends, { b: { a: STEPPED } });
    assert.equal(serializeChart(parseChartText(text)), text);
  });

  test('turns an older bend share into days after the earlier task', () => {
    const fromFour = parseChart({ ...gappedChart(), version: GROUP_GAPS_VERSION, linkBends: { b: { a: HALF } } });
    assert.equal(fromFour.version, CHART_VERSION);
    assert.deepEqual(fromFour.linkBends, { b: { a: [{ x: HALF * GAP_DAYS, y: 1 }] } });
    const fromFive = parseChart({ ...gappedChart(), version: ROUTE_POINTS_VERSION, linkBends: { b: { a: [{ x: HALF, y: HALF }] } } });
    assert.deepEqual(fromFive.linkBends, { b: { a: [{ x: HALF * GAP_DAYS, y: HALF }] } });
    assert.throws(() => parseChart({ ...gappedChart(), version: GROUP_GAPS_VERSION, linkBends: { b: { a: 0 } } }), /above 0 up to 1/);
    assert.throws(
      () => parseChart({ ...gappedChart(), version: ROUTE_POINTS_VERSION, linkBends: { b: { a: [{ x: 1, y: -1 }] } } }),
      /from 0 to 1/,
    );
  });

  const withoutGaps = (chart) => ({
    ...chart,
    phases: chart.phases.map((phase) => Object.fromEntries(Object.entries(phase).filter(([key]) => key !== 'gapRows'))),
  });

  test('upgrades a version 2 chart, which has no bends, to the current version', () => {
    const { linkBends, ...previous } = withoutGaps(validChart());
    assert.deepEqual(linkBends, {});
    const upgraded = parseChart({ ...previous, version: PREVIOUS_CHART_VERSION });
    assert.equal(upgraded.version, CHART_VERSION);
    assert.deepEqual(upgraded.linkBends, {});
    assert.throws(() => parseChart({ ...previous, version: LINK_BENDS_VERSION }), /missing linkBends/);
    assert.throws(() => parseChart({ ...withoutGaps(validChart()), version: PREVIOUS_CHART_VERSION }), /unknown linkBends/);
  });

  test('upgrades a version 3 chart, which has no group gaps, with no space above any group', () => {
    const upgraded = parseChart({ ...withoutGaps(validChart()), version: LINK_BENDS_VERSION });
    assert.equal(upgraded.version, CHART_VERSION);
    assert.ok(upgraded.phases.every((phase) => phase.gapRows === GAP_ROWS_MIN));
    assert.throws(() => parseChart({ ...withoutGaps(validChart()), version: CHART_VERSION }), /missing gapRows/);
  });

  test('a group gap is a whole number of rows within the limit', () => {
    const gapped = (gapRows) => ({ ...validChart(), phases: validChart().phases.map((phase) => ({ ...phase, gapRows })) });
    assert.equal(parseChart(gapped(GAP_ROWS_MAX)).phases[0].gapRows, GAP_ROWS_MAX);
    assert.throws(() => parseChart(gapped(GAP_ROWS_MAX + 1)), /gapRows/);
    assert.throws(() => parseChart(gapped(-1)), /gapRows/);
  });

  test('rejects bends for missing links and out-of-range values', () => {
    assert.throws(() => parseChart({ ...validChart(), linkBends: { a: { b: HALF_BEND } } }), /no such link/);
    assert.throws(() => parseChart({ ...validChart(), linkBends: { ghost: { a: HALF_BEND } } }), /no task "ghost"/);
    assert.throws(() => parseChart({ ...validChart(), linkBends: { b: { a: HALF } } }), /expected a list/);
    assert.throws(() => parseChart({ ...validChart(), linkBends: { b: { a: [{ x: TOO_FAR, y: 1 }] } } }), /from -3650 to 3650/);
    assert.throws(() => parseChart({ ...validChart(), linkBends: { b: { a: [] } } }), /1 to 24 points/);
    assert.throws(() => parseChart({ ...validChart(), linkBends: { b: { a: [{ x: HALF }] } } }), /y/);
    assert.throws(() => parseChart({ ...validChart(), linkBends: { b: {} } }), /at least one link/);
  });
});
