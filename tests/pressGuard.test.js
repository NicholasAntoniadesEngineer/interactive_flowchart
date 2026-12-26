import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isStrayClick } from '../src/view/pressGuard.js';

const POINTER_DETAIL = 1;
const KEYBOARD_DETAIL = 0;

describe('press guard', () => {
  const label = Object.freeze({ name: 'label' });
  const row = Object.freeze({ name: 'row' });

  test('lets a click through on the button that took the press', () => {
    assert.equal(isStrayClick({ button: label, pressed: label, detail: POINTER_DETAIL }), false);
  });

  test('stops a click that lands on a button the finger never pressed', () => {
    assert.equal(isStrayClick({ button: label, pressed: null, detail: POINTER_DETAIL }), true);
    assert.equal(isStrayClick({ button: label, pressed: row, detail: POINTER_DETAIL }), true);
  });

  test('ignores clicks off buttons and keyboard clicks', () => {
    assert.equal(isStrayClick({ button: null, pressed: row, detail: POINTER_DETAIL }), false);
    assert.equal(isStrayClick({ button: label, pressed: null, detail: KEYBOARD_DETAIL }), false);
  });
});
