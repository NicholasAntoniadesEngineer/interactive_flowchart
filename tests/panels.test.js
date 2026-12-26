import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  DEFAULT_COLLAPSED_PANELS,
  PANELS,
  normalizeCollapsedPanels,
  requirePanel,
  togglePanelIn,
} from '../src/app/panels.js';
import { PREFERENCE_DEFAULTS, Session } from '../src/app/session.js';
import { DraftStore } from '../src/persistence/draftStore.js';
import { Preferences } from '../src/persistence/preferences.js';
import { buildViewModel } from '../src/view/viewModel.js';
import { MOVE_DOWN, MOVE_UP } from '../src/domain/chartEdits.js';
import { buildChart, buildTask, MemoryStorage } from './fixtures.js';

const sessionOn = (storage) =>
  new Session({
    locale: 'en-GB',
    saveFile: async () => {},
    writeClipboard: async () => {},
    projectStore: null,
    drafts: new DraftStore(storage),
    preferences: new Preferences(storage, PREFERENCE_DEFAULTS),
    confirmChoice: async () => null,
    baseUrl: 'http://localhost/',
    keepStorage: async () => true,
    isStandalone: () => false,
  });

describe('collapsible panels', () => {
  test('covers the task list and the task editor', () => {
    assert.deepEqual(PANELS, ['list', 'editor']);
  });

  test('starts with every panel open', () => {
    assert.deepEqual(DEFAULT_COLLAPSED_PANELS, { list: false, editor: false });
    assert.deepEqual(sessionOn(new MemoryStorage()).store.state.collapsedPanels, {
      list: false,
      editor: false,
    });
  });

  test('keeps only true flags for known panels from storage', () => {
    assert.deepEqual(normalizeCollapsedPanels({ list: true, editor: 'yes', table: true }), {
      list: true,
      editor: false,
    });
    assert.deepEqual(normalizeCollapsedPanels(null), { list: false, editor: false });
  });

  test('rejects an unknown panel loudly', () => {
    assert.throws(() => requirePanel('table'), RangeError);
    assert.throws(() => togglePanelIn(DEFAULT_COLLAPSED_PANELS, 'table'), RangeError);
  });

  test('toggling one panel leaves the other alone', () => {
    const once = togglePanelIn(DEFAULT_COLLAPSED_PANELS, 'list');
    assert.deepEqual(once, { list: true, editor: false });
    assert.deepEqual(togglePanelIn(once, 'list'), { list: false, editor: false });
  });

  test('togglePanel updates the state and is remembered', () => {
    const storage = new MemoryStorage();
    const session = sessionOn(storage);
    session.actions.togglePanel('editor');
    assert.deepEqual(session.store.state.collapsedPanels, { list: false, editor: true });
    assert.deepEqual(sessionOn(storage).store.state.collapsedPanels, { list: false, editor: true });
  });

  test('togglePanel refuses an unknown panel without changing anything', () => {
    const session = sessionOn(new MemoryStorage());
    assert.throws(() => session.actions.togglePanel('table'), RangeError);
    assert.deepEqual(session.store.state.collapsedPanels, { list: false, editor: false });
  });

  test('the view model carries the collapsed panels', () => {
    const session = sessionOn(new MemoryStorage());
    session.actions.togglePanel('list');
    const viewModel = buildViewModel({ ...session.store.state, chart: buildChart([buildTask()]) });
    assert.deepEqual(viewModel.collapsedPanels, { list: true, editor: false });
  });
});

describe('moving a task keeps it in view', () => {
  const chartWithGroups = buildChart([
    buildTask({ id: 'a' }),
    buildTask({ id: 'b', phaseId: 'phase-b' }),
    buildTask({ id: 'c', phaseId: 'phase-b' }),
  ]);

  const openedOn = (chart) => {
    const storage = new MemoryStorage();
    const session = sessionOn(storage);
    session.store.update({ chart, document: { kind: 'local', key: 'local:test', status: 'local' } });
    return session;
  };

  test('a move into a collapsed group opens that group', () => {
    const session = openedOn(chartWithGroups);
    session.actions.setCollapsed(['phase-b']);
    session.actions.moveTask('a', MOVE_DOWN);
    const moved = session.store.state.chart.tasks.find((task) => task.id === 'a');
    assert.equal(moved.phaseId, 'phase-b');
    assert.deepEqual([...session.store.state.collapsedIds], []);
  });

  test('a refused or empty move leaves the collapsed groups alone', () => {
    const session = openedOn(chartWithGroups);
    session.actions.setCollapsed(['phase-b']);
    session.actions.moveTask('a', MOVE_UP);
    assert.deepEqual([...session.store.state.collapsedIds], ['phase-b']);
  });
});
