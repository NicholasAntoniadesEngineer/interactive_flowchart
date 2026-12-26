import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { anchorBox, checkMenuGroups, menuSide } from '../src/view/contextMenu.js';

const VIEWPORT = Object.freeze({ width: 390, height: 840 });
const ROW_RECT = Object.freeze({ left: 0, top: 300, right: 390, bottom: 348 });
const TOUCH = Object.freeze({ x: 120, y: 320 });
const MENU_BLOCK = 280;
const ROOMY = 400;
const TIGHT = 200;
const TIGHTER = 150;
const OFF_EDGE = 40;
const MENU_INLINE = 240;
const NO_ROOM = 0;

const item = (id, extra = {}) => ({ id, label: id, tip: `Do ${id}`, run: () => {}, ...extra });

describe('menu groups', () => {
  test('accepts one to three groups with a destructive item last', () => {
    const groups = [[item('add')], [item('select')], [item('delete', { tone: 'danger' })]];
    assert.equal(checkMenuGroups(groups), groups);
  });

  test('rejects no groups and more than three', () => {
    assert.throws(() => checkMenuGroups([]), RangeError);
    assert.throws(
      () => checkMenuGroups([[item('a')], [item('b')], [item('c')], [item('d')]]),
      RangeError,
    );
  });

  test('rejects an empty group', () => {
    assert.throws(() => checkMenuGroups([[item('a')], []]), RangeError);
  });

  test('rejects a destructive item before an ordinary one', () => {
    assert.throws(
      () => checkMenuGroups([[item('delete', { tone: 'danger' })], [item('select')]]),
      RangeError,
    );
  });

  test('needs a label, a tip and a run function on every item', () => {
    assert.throws(() => checkMenuGroups([[item('a', { tip: '' })]]), TypeError);
    assert.throws(() => checkMenuGroups([[item('a', { label: ' ' })]]), TypeError);
    assert.throws(() => checkMenuGroups([[item('a', { run: null })]]), TypeError);
  });

  test('rejects repeated ids', () => {
    assert.throws(() => checkMenuGroups([[item('a')], [item('a')]]), RangeError);
  });

  test('rejects an unknown icon and a non-boolean checked state', () => {
    assert.throws(() => checkMenuGroups([[item('a', { icon: 'sparkle' })]]), RangeError);
    assert.throws(() => checkMenuGroups([[item('a', { checked: 'yes' })]]), TypeError);
    assert.doesNotThrow(() => checkMenuGroups([[item('a', { icon: 'trash', checked: false })]]));
  });
});

describe('menu anchor box', () => {
  test('anchors at the touch x across the full height of the touched row', () => {
    assert.deepEqual(anchorBox({ rect: ROW_RECT, point: TOUCH, viewport: VIEWPORT }), {
      left: TOUCH.x,
      top: ROW_RECT.top,
      width: 1,
      height: ROW_RECT.bottom - ROW_RECT.top,
    });
  });

  test('covers a touch that lands outside the drawn element', () => {
    const below = { x: TOUCH.x, y: ROW_RECT.bottom + OFF_EDGE };
    const box = anchorBox({ rect: ROW_RECT, point: below, viewport: VIEWPORT });
    assert.equal(box.top, ROW_RECT.top);
    assert.equal(box.top + box.height, below.y + 1);
  });

  test('keeps the point inside the viewport', () => {
    const box = anchorBox({ rect: ROW_RECT, point: { x: VIEWPORT.width + OFF_EDGE, y: TOUCH.y }, viewport: VIEWPORT });
    assert.equal(box.left, VIEWPORT.width - 1);
  });

  test('uses the element box when there is no touch point', () => {
    const chip = { left: VIEWPORT.width - OFF_EDGE, top: -OFF_EDGE, right: VIEWPORT.width + OFF_EDGE, bottom: OFF_EDGE };
    assert.deepEqual(anchorBox({ rect: chip, point: null, viewport: VIEWPORT }), {
      left: VIEWPORT.width - OFF_EDGE,
      top: 0,
      width: OFF_EDGE,
      height: OFF_EDGE,
    });
  });
});

describe('menu side', () => {
  const room = (below, above, beside = NO_ROOM, whole = NO_ROOM) => ({
    below,
    above,
    beside,
    whole,
    menuBlock: MENU_BLOCK,
    menuInline: MENU_INLINE,
  });

  test('opens below when it fits there', () => {
    assert.equal(menuSide(room(ROOMY, ROOMY, ROOMY)), 'below');
  });

  test('flips above when only the space above fits', () => {
    assert.equal(menuSide(room(TIGHT, ROOMY, ROOMY)), 'above');
  });

  test('sits beside the item when neither side fits but there is room across', () => {
    assert.equal(menuSide(room(TIGHT, TIGHTER, ROOMY)), 'beside');
  });

  test('covers the item, whole, when only the full screen height fits', () => {
    assert.equal(menuSide(room(TIGHT, TIGHTER, NO_ROOM, ROOMY)), 'over');
    assert.equal(menuSide(room(TIGHT, TIGHTER, ROOMY, ROOMY)), 'beside');
  });

  test('takes the roomier side and scrolls when nothing fits', () => {
    assert.equal(menuSide(room(TIGHT, TIGHTER)), 'below');
    assert.equal(menuSide(room(TIGHTER, TIGHT)), 'above');
  });
});
