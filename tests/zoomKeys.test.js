import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { installKeyboardShortcuts, zoomCommand } from '../src/view/keyboard.js';
import { ZOOM_STEP } from '../src/view/timeline/zoomMath.js';

const keyOf = (key, modifiers = {}) => ({ key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...modifiers });

describe('zoom keys', () => {
  test('plus or equals zooms in and minus zooms out', () => {
    const zooms = [];
    const zoomBy = (factor) => zooms.push(factor);
    zoomCommand(keyOf('='), zoomBy, assert.fail)();
    zoomCommand(keyOf('+', { shiftKey: true }), zoomBy, assert.fail)();
    zoomCommand(keyOf('-'), zoomBy, assert.fail)();
    assert.deepEqual(zooms, [ZOOM_STEP, ZOOM_STEP, 1 / ZOOM_STEP]);
  });

  test('Option with plus or minus changes the row height, by key position', () => {
    const rows = [];
    zoomCommand(keyOf('≠', { altKey: true, code: 'Equal' }), assert.fail, (factor) => rows.push(factor))();
    zoomCommand(keyOf('–', { altKey: true, code: 'Minus' }), assert.fail, (factor) => rows.push(factor))();
    assert.deepEqual(rows, [ZOOM_STEP, 1 / ZOOM_STEP]);
  });

  test('with Command or Control the browser keeps its own zoom', () => {
    for (const modifier of ['metaKey', 'ctrlKey']) {
      assert.equal(zoomCommand(keyOf('=', { [modifier]: true, code: 'Equal' }), assert.fail, assert.fail), null);
    }
    assert.equal(zoomCommand(keyOf('a'), assert.fail, assert.fail), null);
  });

  test('installing without zoomBy is refused', () => {
    assert.throws(() => installKeyboardShortcuts({ target: {}, actions: {}, getViewModel: () => null }), TypeError);
  });
});

describe('row scale and timeline extent', async () => {
  const { clampRowScale, normalizeRowScale, extendedTimeline, NO_EXTENT, ROW_SCALE_MAX, ROW_SCALE_MIN } = await import(
    '../src/app/rowScale.js'
  );
  const TOO_TALL = 9;
  const SIXTY_DAYS = 60;

  test('the row scale stays within its limits and rejects non-numbers', () => {
    assert.equal(clampRowScale(TOO_TALL), ROW_SCALE_MAX);
    assert.equal(clampRowScale(0), ROW_SCALE_MIN);
    assert.throws(() => clampRowScale('2'), TypeError);
    assert.equal(normalizeRowScale('2'), 1);
  });

  test('the timeline grows on either side by whole days', () => {
    const extent = extendedTimeline(extendedTimeline(NO_EXTENT, 'after', SIXTY_DAYS), 'before', SIXTY_DAYS);
    assert.deepEqual(extent, { before: SIXTY_DAYS, after: SIXTY_DAYS, below: 0 });
    assert.throws(() => extendedTimeline(NO_EXTENT, 'later', 1), RangeError);
    assert.throws(() => extendedTimeline(NO_EXTENT, 'after', 0), RangeError);
  });
});
