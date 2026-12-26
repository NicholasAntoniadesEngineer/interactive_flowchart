import assert from 'node:assert/strict';
import { ROW_SCALE_DEFAULT } from '../src/app/rowScale.js';
import { describe, test } from 'node:test';
import {
  applyMetrics,
  DEFAULT_SETTINGS,
  FONT_SIZES,
  normalizeSettings,
  resolveMetrics,
} from '../src/app/settings.js';

describe('settings', () => {
  test('defaults to Baskerville', () => {
    assert.match(resolveMetrics(DEFAULT_SETTINGS, null, ROW_SCALE_DEFAULT).fontStack, /^Baskerville/);
  });

  test('replaces unknown stored values with defaults', () => {
    assert.deepEqual(normalizeSettings({ fontFamily: 'comic', theme: 'dark' }), {
      ...DEFAULT_SETTINGS,
      theme: 'dark',
    });
  });

  test('snaps link lines unless turned off', () => {
    assert.equal(DEFAULT_SETTINGS.snapLines, 'on');
    assert.equal(normalizeSettings({ snapLines: 'off' }).snapLines, 'off');
    assert.equal(normalizeSettings({ snapLines: 'maybe' }).snapLines, 'on');
  });

  test('larger text sizes give taller rows', () => {
    const heights = FONT_SIZES.map((size) =>
      resolveMetrics({ ...DEFAULT_SETTINGS, fontSize: size.id }, null, ROW_SCALE_DEFAULT).rowHeight,
    );
    assert.deepEqual(heights, heights.toSorted((left, right) => left - right));
  });

  test('maps the theme to a colour scheme', () => {
    assert.equal(resolveMetrics({ ...DEFAULT_SETTINGS, theme: 'light' }, null, ROW_SCALE_DEFAULT).colorScheme, 'light');
    assert.equal(resolveMetrics(DEFAULT_SETTINGS, null, ROW_SCALE_DEFAULT).colorScheme, 'light dark');
  });

  test('the phone and short classes use the phone sizes', () => {
    for (const shellClass of ['phone', 'short']) {
      for (const size of FONT_SIZES) {
        const metrics = resolveMetrics({ ...DEFAULT_SETTINGS, fontSize: size.id }, shellClass, ROW_SCALE_DEFAULT);
        assert.deepEqual(
          [metrics.basePixels, metrics.rowHeight, metrics.headerHeight, metrics.queryPixels],
          [size.phoneBasePixels, size.phoneRowHeight, size.phoneHeaderHeight, size.basePixels],
        );
      }
    }
  });

  test('every other class, or none, keeps the desktop sizes', () => {
    for (const shellClass of ['tablet', 'wide', undefined, null]) {
      for (const size of FONT_SIZES) {
        const metrics = resolveMetrics({ ...DEFAULT_SETTINGS, fontSize: size.id }, shellClass, ROW_SCALE_DEFAULT);
        assert.deepEqual(
          [metrics.basePixels, metrics.rowHeight, metrics.headerHeight, metrics.queryPixels],
          [size.basePixels, size.rowHeight, size.headerHeight, size.basePixels],
        );
      }
    }
  });

  test('phone rows are at least the touch target at every text size', () => {
    const touchTarget = 44;
    for (const size of FONT_SIZES) {
      assert.ok(size.phoneRowHeight >= touchTarget, size.id);
      assert.ok(size.phoneHeaderHeight >= touchTarget, size.id);
    }
  });

  test('applyMetrics publishes the query font next to the phone-aware base', () => {
    const properties = new Map();
    const root = { style: { setProperty: (name, value) => properties.set(name, value) }, dataset: {} };
    applyMetrics(root, resolveMetrics(DEFAULT_SETTINGS, 'phone', ROW_SCALE_DEFAULT));
    assert.equal(properties.get('--font-base'), '17px');
    assert.equal(properties.get('--font-query'), '15px');
    assert.equal(properties.get('--row-height'), '48px');
  });
});
