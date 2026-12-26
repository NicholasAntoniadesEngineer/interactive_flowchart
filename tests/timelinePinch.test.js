import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { installPinch } from '../src/view/timeline/pinchZoom.js';

const CENTER = Object.freeze({ x: 120, y: 340 });
const WIDER = 1.5;
const WIDEST = 2;

const gesture = (type, { scale = 1, point = CENTER } = {}) => {
  const event = new Event(type, { cancelable: true });
  return Object.assign(event, { scale, clientX: point.x, clientY: point.y });
};

const fromNode = (host, node, type, options) => {
  const event = gesture(type, options);
  Object.defineProperty(event, 'target', { value: node });
  host.listeners.get(type)?.(event);
  return event;
};

const fakeHost = () => {
  const listeners = new Map();
  return { listeners, addEventListener: (type, listener) => listeners.set(type, listener) };
};

const recorder = (enabled = () => true) => {
  const calls = [];
  return {
    calls,
    enabled,
    onStart: (center) => calls.push(['start', center]),
    onChange: (scale) => calls.push(['change', scale]),
    onEnd: (scale) => calls.push(['end', scale]),
  };
};

describe('pinch zoom gestures', () => {
  test('follows the node under the fingers after a redraw removes it', () => {
    const host = fakeHost();
    const bar = new EventTarget();
    const record = recorder();
    installPinch({ hosts: [host], ...record });
    assert.equal(fromNode(host, bar, 'gesturestart').defaultPrevented, true);
    const change = gesture('gesturechange', { scale: WIDER });
    bar.dispatchEvent(change);
    const end = gesture('gestureend', { scale: WIDEST });
    bar.dispatchEvent(end);
    assert.equal(change.defaultPrevented, true);
    assert.equal(end.defaultPrevented, true);
    assert.deepEqual(record.calls, [
      ['start', CENTER],
      ['change', WIDER],
      ['end', WIDEST],
    ]);
  });

  test('ends cleanly so the next pinch starts afresh', () => {
    const host = fakeHost();
    const first = new EventTarget();
    const second = new EventTarget();
    const record = recorder();
    installPinch({ hosts: [host], ...record });
    fromNode(host, first, 'gesturestart');
    first.dispatchEvent(gesture('gestureend', { scale: WIDER }));
    first.dispatchEvent(gesture('gesturechange', { scale: WIDEST }));
    fromNode(host, second, 'gesturestart');
    second.dispatchEvent(gesture('gestureend', { scale: WIDEST }));
    assert.deepEqual(
      record.calls.map(([kind]) => kind),
      ['start', 'end', 'start', 'end'],
    );
  });

  test('ignores a second start while a pinch runs, and pinches only when enabled', () => {
    const host = fakeHost();
    const node = new EventTarget();
    const record = recorder();
    installPinch({ hosts: [host], ...record });
    fromNode(host, node, 'gesturestart');
    assert.equal(fromNode(host, new EventTarget(), 'gesturestart').defaultPrevented, false);
    assert.equal(record.calls.length, 1);

    const idleHost = fakeHost();
    const idle = recorder(() => false);
    installPinch({ hosts: [idleHost], ...idle });
    assert.equal(fromNode(idleHost, node, 'gesturestart').defaultPrevented, false);
    assert.deepEqual(idle.calls, []);
  });

  test('needs a client point to anchor the zoom', () => {
    const host = fakeHost();
    installPinch({ hosts: [host], ...recorder() });
    assert.throws(
      () => fromNode(host, new EventTarget(), 'gesturestart', { point: { x: Number.NaN, y: Number.NaN } }),
      TypeError,
    );
  });
});
