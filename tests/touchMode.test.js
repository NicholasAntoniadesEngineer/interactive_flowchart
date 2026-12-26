import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { findTask } from '../src/domain/chart.js';
import { removeTask } from '../src/domain/chartEdits.js';
import { scheduleChart } from '../src/domain/schedule.js';
import { createTouchMode } from '../src/view/shell/touchMode.js';
import { buildChart, buildTask } from './fixtures.js';

const planChart = () =>
  buildChart([
    buildTask({ id: 'design', name: 'Design' }),
    buildTask({ id: 'build', name: 'Build', dependsOn: ['design'] }),
    buildTask({ id: 'launch', name: 'Launch', phaseId: 'phase-b' }),
  ]);

const harness = ({ selection = null } = {}) => {
  const calls = [];
  const messages = [];
  const state = { renders: 0 };
  const show = (chart, nextSelection) => {
    state.viewModel = { chart, schedule: scheduleChart(chart), selection: nextSelection };
  };
  show(planChart(), selection);
  const actions = {
    selectTask: (taskId, modifiers) => {
      calls.push(['selectTask', taskId, modifiers]);
      show(state.viewModel.chart, { kind: 'tasks', ids: [taskId], anchorId: taskId });
    },
    clearSelection: () => {
      calls.push(['clearSelection']);
      show(state.viewModel.chart, null);
    },
    edit: (label, transform) => {
      calls.push(['edit', label]);
      show(transform(state.viewModel.chart), state.viewModel.selection);
    },
  };
  const root = Object.assign(new EventTarget(), { dataset: {} });
  const touch = createTouchMode({
    root,
    actions,
    feedback: { changed: (message) => messages.push(message) },
    getViewModel: () => state.viewModel,
    onChange: () => {
      state.renders += 1;
    },
  });
  return { touch, root, calls, messages, state, show };
};

const escape = () => Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' });

const settled = () => new Promise((resolve) => setTimeout(resolve));

describe('touch modes', () => {
  test('starts browsing and leaves taps to the views', () => {
    const { touch, root, calls } = harness();
    assert.deepEqual(touch.mode(), { kind: 'browse' });
    assert.equal(root.dataset.touchMode, 'browse');
    assert.equal(touch.pick('design'), false);
    assert.equal(touch.isLinkTarget('launch'), false);
    assert.deepEqual(calls, []);
  });

  test('select mode starts on the held task and toggles each picked task', () => {
    const { touch, root, calls, state } = harness();
    touch.startSelect('design');
    assert.deepEqual(touch.mode(), { kind: 'select' });
    assert.equal(root.dataset.touchMode, 'select');
    assert.ok(state.renders > 0);
    assert.equal(touch.pick('launch'), true);
    assert.deepEqual(calls, [
      ['selectTask', 'design', undefined],
      ['selectTask', 'launch', { extend: true }],
    ]);
  });

  test('select mode from the menu keeps tasks already selected', () => {
    const { touch, calls } = harness({ selection: { kind: 'tasks', ids: ['build'], anchorId: 'build' } });
    touch.startSelect();
    assert.deepEqual(calls, []);
    assert.equal(touch.mode().kind, 'select');
  });

  test('select mode drops a group selection', () => {
    const { touch, calls } = harness({ selection: { kind: 'phase', id: 'phase-a' } });
    touch.startSelect();
    assert.deepEqual(calls, [['clearSelection']]);
  });

  test('cancel returns to browsing and keeps the selection', () => {
    const { touch, root, calls, state } = harness();
    touch.startSelect('design');
    const renders = state.renders;
    touch.cancel();
    assert.deepEqual(touch.mode(), { kind: 'browse' });
    assert.equal(root.dataset.touchMode, 'browse');
    assert.equal(state.renders, renders + 1);
    assert.deepEqual(calls, [['selectTask', 'design', undefined]]);
  });

  test('cancel while browsing does nothing', () => {
    const { touch, state } = harness();
    touch.cancel();
    assert.equal(state.renders, 0);
  });

  test('rejects an unknown task', () => {
    const { touch, root } = harness();
    assert.throws(() => touch.startLink('missing'), RangeError);
    assert.throws(() => touch.startSelect('missing'), RangeError);
    assert.equal(root.dataset.touchMode, 'browse');
  });

  test('link mode marks only the tasks the source may wait for', () => {
    const { touch, root } = harness();
    touch.startLink('build');
    assert.deepEqual(touch.mode(), { kind: 'link', taskId: 'build' });
    assert.equal(root.dataset.touchMode, 'link');
    assert.equal(touch.isLinkTarget('launch'), true);
    assert.equal(touch.isLinkTarget('build'), false);
    assert.equal(touch.isLinkTarget('design'), false);
  });

  test('an invalid pick is swallowed and keeps link mode', () => {
    const { touch, calls } = harness();
    touch.startLink('build');
    assert.equal(touch.pick('design'), true);
    assert.equal(touch.pick('build'), true);
    assert.deepEqual(calls, []);
    assert.equal(touch.mode().kind, 'link');
  });

  test('a valid pick adds the link, reports it and returns to browsing', async () => {
    const { touch, calls, messages, state } = harness();
    touch.startLink('launch');
    assert.equal(touch.pick('build'), true);
    assert.deepEqual(calls, [['edit', 'Add link']]);
    assert.deepEqual(findTask(state.viewModel.chart, 'launch').dependsOn, ['build']);
    assert.deepEqual(touch.mode(), { kind: 'browse' });
    await settled();
    assert.deepEqual(messages, ['Launch waits for Build']);
  });

  test('link mode ends when its task is gone and lets the tap through', () => {
    const { touch, show, state } = harness();
    touch.startLink('launch');
    show(removeTask(state.viewModel.chart, 'launch'), null);
    assert.equal(touch.isLinkTarget('build'), false);
    assert.equal(touch.pick('build'), false);
    assert.deepEqual(touch.mode(), { kind: 'browse' });
  });

  test('link targets follow chart edits', () => {
    const { touch, show, state } = harness();
    touch.startLink('launch');
    assert.equal(touch.isLinkTarget('design'), true);
    show(removeTask(state.viewModel.chart, 'design'), null);
    assert.equal(touch.isLinkTarget('design'), false);
    assert.equal(touch.isLinkTarget('build'), true);
  });

  test('Escape leaves link mode', () => {
    const { touch, root, calls } = harness();
    touch.startLink('launch');
    const key = escape();
    root.dispatchEvent(key);
    assert.equal(key.defaultPrevented, true);
    assert.deepEqual(touch.mode(), { kind: 'browse' });
    assert.deepEqual(calls, []);
  });

  test('Escape ends select mode like Done', () => {
    const { touch, root, calls } = harness();
    touch.startSelect('design');
    root.dispatchEvent(escape());
    assert.deepEqual(touch.mode(), { kind: 'browse' });
    assert.deepEqual(calls.at(-1), ['clearSelection']);
  });

  test('Escape is left alone while browsing', () => {
    const { touch, root } = harness();
    touch.startLink('launch');
    touch.cancel();
    const key = escape();
    root.dispatchEvent(key);
    assert.equal(key.defaultPrevented, false);
  });

  test('the task menu stays shut outside browsing', () => {
    const { touch } = harness();
    touch.startSelect('design');
    assert.doesNotThrow(() => touch.menu({ taskId: 'missing', anchor: null }));
  });

  test('the task menu rejects an unknown task', () => {
    const { touch } = harness();
    assert.throws(() => touch.menu({ taskId: 'missing', anchor: null }), RangeError);
  });

  test('exposes exactly the shared touch contract', () => {
    const { touch } = harness();
    assert.deepEqual(Object.keys(touch).sort(), [
      'cancel',
      'isLinkTarget',
      'menu',
      'mode',
      'pick',
      'startLink',
      'startSelect',
    ]);
    assert.ok(Object.isFrozen(touch));
  });
});
