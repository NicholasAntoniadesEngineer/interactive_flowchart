import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { keyboardOverlap } from '../src/view/inspector/keyboardLift.js';

const SCREEN = 852;
const KEYBOARD = 336;
const BAR = 48;
const PANNED = 120;
const FRACTION = 0.4;

describe('keyboard overlap', () => {
  test('is zero while the visual viewport fills the layout', () => {
    assert.equal(keyboardOverlap({ layoutBottom: SCREEN - BAR, viewportTop: 0, viewportHeight: SCREEN }), 0);
  });

  test('lifts the sheet by the part the keyboard covers', () => {
    assert.equal(
      keyboardOverlap({ layoutBottom: SCREEN - BAR, viewportTop: 0, viewportHeight: SCREEN - KEYBOARD }),
      KEYBOARD - BAR,
    );
  });

  test('counts a panned visual viewport', () => {
    assert.equal(
      keyboardOverlap({ layoutBottom: SCREEN - BAR, viewportTop: PANNED, viewportHeight: SCREEN - KEYBOARD }),
      KEYBOARD - BAR - PANNED,
    );
  });

  test('rounds to whole pixels and never goes negative', () => {
    assert.equal(
      keyboardOverlap({ layoutBottom: SCREEN, viewportTop: 0, viewportHeight: SCREEN - KEYBOARD - FRACTION }),
      KEYBOARD,
    );
    assert.equal(keyboardOverlap({ layoutBottom: BAR, viewportTop: 0, viewportHeight: SCREEN }), 0);
  });
});
