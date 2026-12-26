import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, test } from 'node:test';
import { PREFERENCE_DEFAULTS, Session } from '../src/app/session.js';
import { DraftStore } from '../src/persistence/draftStore.js';
import { Preferences } from '../src/persistence/preferences.js';
import { applyShell, namesFlag } from '../src/view/shell/shellState.js';
import { buildViewModel } from '../src/view/viewModel.js';
import { buildChart, buildTask, MemoryStorage } from './fixtures.js';

const PREFERENCES_KEY = 'waterfall:preferences';
const TIMELINE_CSS_URL = new URL('../styles/timeline.css', import.meta.url);
const TOOLBAR_CSS_URL = new URL('../styles/toolbar.css', import.meta.url);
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

describe('task names in the timeline', () => {
  test('show by default', () => {
    assert.equal(PREFERENCE_DEFAULTS.showNames, true);
    assert.equal(sessionOn(new MemoryStorage()).store.state.showNames, true);
  });

  test('setShowNames updates the state and is remembered across sessions', () => {
    const storage = new MemoryStorage();
    const session = sessionOn(storage);
    session.actions.setShowNames(false);
    assert.equal(session.store.state.showNames, false);
    assert.equal(sessionOn(storage).store.state.showNames, false);
    sessionOn(storage).actions.setShowNames(true);
    assert.equal(sessionOn(storage).store.state.showNames, true);
  });

  test('setShowNames refuses anything but a boolean without changing anything', () => {
    const storage = new MemoryStorage();
    const session = sessionOn(storage);
    for (const value of NOT_BOOLEANS) {
      assert.throws(() => session.actions.setShowNames(value), TypeError);
    }
    assert.equal(session.store.state.showNames, true);
    assert.equal(storage.getItem(PREFERENCES_KEY), null);
  });

  test('a stored value that is not a boolean reads as shown', () => {
    const storage = new MemoryStorage();
    storage.setItem(PREFERENCES_KEY, JSON.stringify({ showNames: 'no' }));
    assert.equal(sessionOn(storage).store.state.showNames, true);
  });

  test('the view model carries the option', () => {
    const session = sessionOn(new MemoryStorage());
    assert.equal(viewModelOf(session).showNames, true);
    session.actions.setShowNames(false);
    assert.equal(viewModelOf(session).showNames, false);
  });

  test('namesFlag maps the option to the root flag and refuses anything else', () => {
    assert.equal(namesFlag(true), 'shown');
    assert.equal(namesFlag(false), 'hidden');
    for (const value of NOT_BOOLEANS) assert.throws(() => namesFlag(value), TypeError);
  });

  test('applyShell publishes the flag on the root', () => {
    const session = sessionOn(new MemoryStorage());
    const root = { dataset: {} };
    applyShell(root, viewModelOf(session));
    assert.equal(root.dataset.names, 'shown');
    session.actions.setShowNames(false);
    applyShell(root, viewModelOf(session));
    assert.equal(root.dataset.names, 'hidden');
  });
});

describe('names style', () => {
  test('hidden names remove the bar labels, the edge labels and the group pills from the timeline', async () => {
    const css = await readFile(TIMELINE_CSS_URL, 'utf8');
    const rule = css.search(
      /:root\[data-names='hidden'\] \.timeline-body :is\(\.timeline-bar-label, \.timeline-labels, \.timeline-groups\) \{\s*display: none;\s*\}/,
    );
    assert.notEqual(rule, -1);
    assert.ok(rule > css.lastIndexOf('.timeline-groups {'), 'the rule must follow every rule that shows the group pills');
  });

  test('the Names button follows the Critical path button into the icon and More layouts', async () => {
    const css = await readFile(TOOLBAR_CSS_URL, 'utf8');
    assert.match(css, /@container toolbar \(width < 64em\)[\s\S]*?\.toolbar-critical,\s*\.toolbar-names \{/);
  });
});
