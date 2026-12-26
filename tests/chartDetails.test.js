import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { PREFERENCE_DEFAULTS, Session } from '../src/app/session.js';
import { DraftStore } from '../src/persistence/draftStore.js';
import { Preferences } from '../src/persistence/preferences.js';
import { applyShell, isEditorOpen } from '../src/view/shell/shellState.js';
import { buildViewModel } from '../src/view/viewModel.js';
import { buildChart, buildTask, MemoryStorage } from './fixtures.js';

const sessionWithChart = () => {
  const storage = new MemoryStorage();
  const session = new Session({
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
  session.store.update({ chart: buildChart([buildTask({ id: 'first' }), buildTask({ id: 'second' })]) });
  return session;
};

const viewModelOf = (session) => buildViewModel(session.store.state);

describe('chart details', () => {
  test('a new session keeps the chart details closed', () => {
    assert.equal(sessionWithChart().store.state.chartDetailsOpen, false);
  });

  test('opening the chart details clears the selection', () => {
    const session = sessionWithChart();
    session.actions.selectTask('first');
    session.actions.openChartDetails();
    assert.equal(session.store.state.chartDetailsOpen, true);
    assert.equal(session.store.state.selection, null);
  });

  test('closeChartDetails closes them', () => {
    const session = sessionWithChart();
    session.actions.openChartDetails();
    session.actions.closeChartDetails();
    assert.equal(session.store.state.chartDetailsOpen, false);
  });

  test('every selection change closes them', () => {
    const selections = [
      (actions) => actions.selectTask('first'),
      (actions) => actions.selectTasks(['first', 'second']),
      (actions) => actions.selectAllTasks(),
      (actions) => actions.selectPhase('phase-a'),
      (actions) => actions.selectRelative(1),
      (actions) => actions.clearSelection(),
      (actions) => actions.addPhase(),
    ];
    for (const select of selections) {
      const session = sessionWithChart();
      session.actions.openChartDetails();
      select(session.actions);
      assert.equal(session.store.state.chartDetailsOpen, false);
    }
  });

  test('the view model carries the flag', () => {
    const session = sessionWithChart();
    session.actions.openChartDetails();
    assert.equal(viewModelOf(session).chartDetailsOpen, true);
  });
});

describe('shell state', () => {
  test('the editor is closed with nothing selected and no chart details', () => {
    assert.equal(isEditorOpen(viewModelOf(sessionWithChart())), false);
  });

  test('the editor opens for a selection', () => {
    const session = sessionWithChart();
    session.actions.selectPhase('phase-a');
    assert.equal(isEditorOpen(viewModelOf(session)), true);
  });

  test('the editor opens for the chart details', () => {
    const session = sessionWithChart();
    session.actions.openChartDetails();
    assert.equal(isEditorOpen(viewModelOf(session)), true);
  });

  test('applyShell publishes the pane, the names, the grid, the editor state, the shell class and the panels', () => {
    const session = sessionWithChart();
    session.actions.setMobilePane('timeline');
    session.actions.setShellClass('phone');
    session.actions.openChartDetails();
    session.actions.togglePanel('list');
    const root = { dataset: {} };
    applyShell(root, viewModelOf(session));
    assert.deepEqual(
      { ...root.dataset },
      {
        mobilePane: 'timeline',
        names: 'shown',
        grid: 'shown',
        editorOpen: 'true',
        shellClass: 'phone',
        listCollapsed: 'true',
        editorCollapsed: 'false',
      },
    );
  });

  test('applyShell refuses a view model without a shell class', () => {
    const session = sessionWithChart();
    assert.throws(() => applyShell({ dataset: {} }, viewModelOf(session)), RangeError);
  });
});
