import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, test } from 'node:test';
import { PREFERENCE_DEFAULTS, Session } from '../src/app/session.js';
import { DraftStore } from '../src/persistence/draftStore.js';
import { Preferences } from '../src/persistence/preferences.js';
import { applyShell, gridFlag } from '../src/view/shell/shellState.js';
import { buildViewModel } from '../src/view/viewModel.js';
import { buildChart, buildTask, MemoryStorage } from './fixtures.js';

const PREFERENCES_KEY = 'waterfall:preferences';
const TIMELINE_CSS_URL = new URL('../styles/timeline.css', import.meta.url);
const NOT_BOOLEANS = Object.freeze(['false', 0, 1, null, undefined, {}]);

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

const viewModelOf = (session) =>
  buildViewModel({ ...session.store.state, chart: buildChart([buildTask()]), shellClass: 'wide' });

describe('gridlines in the timeline', () => {
  test('show by default', () => {
    assert.equal(PREFERENCE_DEFAULTS.showGrid, true);
    assert.equal(sessionOn(new MemoryStorage()).store.state.showGrid, true);
  });

  test('setShowGrid updates the state and is remembered across sessions', () => {
    const storage = new MemoryStorage();
    const session = sessionOn(storage);
    session.actions.setShowGrid(false);
    assert.equal(session.store.state.showGrid, false);
    assert.equal(sessionOn(storage).store.state.showGrid, false);
    sessionOn(storage).actions.setShowGrid(true);
    assert.equal(sessionOn(storage).store.state.showGrid, true);
  });

  test('setShowGrid refuses anything but a boolean without changing anything', () => {
    const storage = new MemoryStorage();
    const session = sessionOn(storage);
    for (const value of NOT_BOOLEANS) {
      assert.throws(() => session.actions.setShowGrid(value), TypeError);
    }
    assert.equal(session.store.state.showGrid, true);
    assert.equal(storage.getItem(PREFERENCES_KEY), null);
  });

  test('a stored value that is not a boolean reads as shown', () => {
    const storage = new MemoryStorage();
    storage.setItem(PREFERENCES_KEY, JSON.stringify({ showGrid: 'no' }));
    assert.equal(sessionOn(storage).store.state.showGrid, true);
  });

  test('hiding the grid leaves the names alone', () => {
    const session = sessionOn(new MemoryStorage());
    session.actions.setShowGrid(false);
    assert.equal(session.store.state.showNames, true);
  });

  test('the view model carries the option', () => {
    const session = sessionOn(new MemoryStorage());
    assert.equal(viewModelOf(session).showGrid, true);
    session.actions.setShowGrid(false);
    assert.equal(viewModelOf(session).showGrid, false);
  });

  test('gridFlag maps the option to the root flag and refuses anything else', () => {
    assert.equal(gridFlag(true), 'shown');
    assert.equal(gridFlag(false), 'hidden');
    for (const value of NOT_BOOLEANS) assert.throws(() => gridFlag(value), TypeError);
  });

  test('applyShell publishes the flag on the root', () => {
    const session = sessionOn(new MemoryStorage());
    const root = { dataset: {} };
    applyShell(root, viewModelOf(session));
    assert.equal(root.dataset.grid, 'shown');
    session.actions.setShowGrid(false);
    applyShell(root, viewModelOf(session));
    assert.equal(root.dataset.grid, 'hidden');
  });
});

describe('grid style', () => {
  test('a hidden grid removes the row dividers and the date gridlines from the timeline', async () => {
    const css = await readFile(TIMELINE_CSS_URL, 'utf8');
    assert.match(
      css,
      /:root\[data-grid='hidden'\] \.timeline-body :is\(\.timeline-row-divider, \.timeline-gridline\) \{\s*display: none;\s*\}/,
    );
  });

  test('the gridlines use their own faded colours, not the shared line colours', async () => {
    const css = await readFile(TIMELINE_CSS_URL, 'utf8');
    assert.match(css, /\.timeline-gridline \{\s*stroke: var\(--timeline-grid-line\);/);
    assert.match(css, /\.timeline-gridline--major \{\s*stroke: var\(--timeline-grid-line-major\);/);
  });
});
