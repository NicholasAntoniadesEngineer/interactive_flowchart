import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  DEFAULT_MOBILE_PANE,
  MOBILE_PANES,
  normalizeMobilePane,
  requireMobilePane,
} from '../src/app/mobilePane.js';
import { PREFERENCE_DEFAULTS, Session } from '../src/app/session.js';
import { DraftStore } from '../src/persistence/draftStore.js';
import { Preferences } from '../src/persistence/preferences.js';
import { buildViewModel } from '../src/view/viewModel.js';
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

describe('mobile pane', () => {
  test('offers the list and the timeline', () => {
    assert.deepEqual(
      MOBILE_PANES.map((pane) => pane.id),
      ['list', 'timeline'],
    );
  });

  test('replaces an unknown stored pane with the default', () => {
    assert.equal(normalizeMobilePane('gantt'), DEFAULT_MOBILE_PANE);
    assert.equal(normalizeMobilePane('timeline'), 'timeline');
  });

  test('rejects an unknown pane loudly', () => {
    assert.throws(() => requireMobilePane('gantt'), RangeError);
  });

  test('a new session shows the list', () => {
    assert.equal(sessionOn(new MemoryStorage()).store.state.mobilePane, 'list');
  });

  test('setMobilePane updates the state and is remembered', () => {
    const storage = new MemoryStorage();
    sessionOn(storage).actions.setMobilePane('timeline');
    assert.equal(sessionOn(storage).store.state.mobilePane, 'timeline');
  });

  test('setMobilePane refuses an unknown pane', () => {
    const session = sessionOn(new MemoryStorage());
    assert.throws(() => session.actions.setMobilePane('gantt'), RangeError);
    assert.equal(session.store.state.mobilePane, 'list');
  });

  test('the view model carries the pane', () => {
    const session = sessionOn(new MemoryStorage());
    session.actions.setMobilePane('timeline');
    const state = { ...session.store.state, chart: buildChart([buildTask()]) };
    assert.equal(buildViewModel(state).mobilePane, 'timeline');
  });
});
