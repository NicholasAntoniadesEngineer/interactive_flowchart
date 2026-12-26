import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { TASK_STATUSES } from '../src/domain/chart.js';
import { hasIcon, iconPaths, statusIconName } from '../src/view/icons.js';

const PHONE_GLYPHS = Object.freeze([
  'chevronLeft',
  'chevronRight',
  'statusNotStarted',
  'statusInProgress',
  'statusBlocked',
  'statusDone',
  'checkCircle',
  'checkCircleEmpty',
  'selectTasks',
  'indent',
  'outdent',
  'moveUp',
  'moveDown',
  'today',
  'disclosure',
  'check',
  'fit',
  'collapseAll',
  'expandAll',
  'link',
  'minus',
  'names',
]);

const LOOKALIKES = Object.freeze([
  ['chevron', 'chevronRight'],
  ['down', 'disclosure'],
  ['up', 'moveUp'],
  ['down', 'moveDown'],
  ['plus', 'minus'],
  ['statusNotStarted', 'checkCircleEmpty'],
  ['statusDone', 'checkCircle'],
  ['statusDone', 'selectTasks'],
  ['checkCircle', 'selectTasks'],
  ['check', 'statusDone'],
  ['collapseAll', 'expandAll'],
  ['names', 'zoom'],
]);

const PATH_DATA = /^M[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/;

const signature = (name) => JSON.stringify(iconPaths(name));

describe('icons', () => {
  test('has every glyph the phone layout uses', () => {
    for (const name of PHONE_GLYPHS) assert.ok(hasIcon(name), name);
  });

  test('ignores inherited object keys', () => {
    assert.equal(hasIcon('toString'), false);
    assert.equal(hasIcon('constructor'), false);
    assert.throws(() => iconPaths('toString'), RangeError);
  });

  test('describes each glyph as stroked or filled path data', () => {
    for (const name of PHONE_GLYPHS) {
      const paths = iconPaths(name);
      assert.ok(paths.length > 0, name);
      for (const path of paths) {
        assert.match(path.d, PATH_DATA, name);
        assert.equal(typeof path.filled, 'boolean', name);
      }
    }
  });

  test('marks filled shapes', () => {
    assert.deepEqual(
      iconPaths('checkCircle').map((path) => path.filled),
      [true],
    );
    assert.ok(iconPaths('statusInProgress').some((path) => path.filled));
    assert.ok(iconPaths('statusDone').every((path) => !path.filled));
  });

  test('keeps similar glyphs distinct', () => {
    for (const [left, right] of LOOKALIKES) {
      assert.notEqual(signature(left), signature(right), `${left} and ${right}`);
    }
  });

  test('rejects an unknown glyph', () => {
    assert.throws(() => iconPaths('sparkle'), RangeError);
  });
});

describe('status icons', () => {
  test('gives every task status its own glyph', () => {
    const names = TASK_STATUSES.map(statusIconName);
    assert.equal(new Set(names).size, TASK_STATUSES.length);
    for (const name of names) assert.ok(hasIcon(name), name);
    assert.equal(new Set(names.map(signature)).size, TASK_STATUSES.length);
  });

  test('rejects an unknown status', () => {
    assert.throws(() => statusIconName('paused'), RangeError);
    assert.throws(() => statusIconName('toString'), RangeError);
  });
});
