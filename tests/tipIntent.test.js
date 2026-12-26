import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createTipIntent, isHoverPointer, isNavigationKey } from '../src/view/tipIntent.js';

const at = (pointerType, x, y) => ({ pointerType, x, y });
const TOUCH_X = 100;
const TOUCH_Y = 200;
const JITTER = 2;
const AWAY = 60;

describe('tip intent', () => {
  test('starts without keyboard intent so a dialog opening never shows a tip', () => {
    assert.equal(createTipIntent().fromKeyboard, false);
  });

  test('Tab and arrow keys mark keyboard navigation', () => {
    const intent = createTipIntent();
    intent.noteKey('Tab');
    assert.equal(intent.fromKeyboard, true);
    intent.noteKey('ArrowDown');
    assert.equal(intent.fromKeyboard, true);
  });

  test('shortcut keys that open a dialog clear keyboard intent', () => {
    const intent = createTipIntent();
    intent.noteKey('Tab');
    intent.noteKey(',');
    assert.equal(intent.fromKeyboard, false);
    intent.noteKey('Tab');
    intent.noteKey('Enter');
    assert.equal(intent.fromKeyboard, false);
  });

  test('a pointer press clears keyboard intent', () => {
    const intent = createTipIntent();
    intent.noteKey('Tab');
    intent.notePress(at('mouse', 0, 0));
    assert.equal(intent.fromKeyboard, false);
  });

  test('modifier and action keys are not navigation', () => {
    for (const key of ['Shift', 'Meta', 'Control', 'Alt', 'Escape', 'Enter', 'a']) {
      assert.equal(isNavigationKey(key), false, key);
    }
  });

  test('only mouse and pen hover', () => {
    assert.equal(isHoverPointer('mouse'), true);
    assert.equal(isHoverPointer('pen'), true);
    assert.equal(isHoverPointer('touch'), false);
    assert.equal(createTipIntent().allowsHover(at('touch', 1, 1)), false);
    assert.equal(createTipIntent().allowsHover(at('mouse', 1, 1)), true);
  });

  test('mouse events replayed at a touch point never hover', () => {
    const intent = createTipIntent();
    intent.notePress(at('touch', TOUCH_X, TOUCH_Y));
    assert.equal(intent.allowsHover(at('mouse', TOUCH_X, TOUCH_Y)), false);
    intent.noteMove(at('mouse', TOUCH_X + JITTER, TOUCH_Y + 1));
    assert.equal(intent.allowsHover(at('mouse', TOUCH_X + JITTER, TOUCH_Y + 1)), false);
  });

  test('a mouse over away from the touch point without a move never hovers', () => {
    const intent = createTipIntent();
    intent.notePress(at('touch', TOUCH_X, TOUCH_Y));
    assert.equal(intent.allowsHover(at('mouse', TOUCH_X + AWAY, TOUCH_Y + AWAY)), false);
  });

  test('a real mouse move away from the touch point restores hover once', () => {
    const intent = createTipIntent();
    intent.notePress(at('touch', TOUCH_X, TOUCH_Y));
    assert.equal(intent.noteMove(at('mouse', TOUCH_X + JITTER, TOUCH_Y)), false);
    assert.equal(intent.noteMove(at('mouse', TOUCH_X + AWAY, TOUCH_Y + AWAY)), true);
    assert.equal(intent.allowsHover(at('mouse', TOUCH_X, TOUCH_Y)), true);
    assert.equal(intent.noteMove(at('mouse', TOUCH_X, TOUCH_Y)), false);
  });

  test('a mouse press forgets the touch point', () => {
    const intent = createTipIntent();
    intent.notePress(at('touch', TOUCH_X, TOUCH_Y));
    intent.notePress(at('mouse', TOUCH_X, TOUCH_Y));
    assert.equal(intent.allowsHover(at('mouse', TOUCH_X, TOUCH_Y)), true);
  });
});
