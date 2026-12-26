import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { collapsibleIds, requireCollapsibleIds } from '../src/app/collapsible.js';
import { PREFERENCE_DEFAULTS, Session } from '../src/app/session.js';
import { isPhoneShell, requireShellClass, SHELL_CLASSES } from '../src/app/shellClass.js';
import { DraftStore } from '../src/persistence/draftStore.js';
import { Preferences } from '../src/persistence/preferences.js';
import { buildViewModel } from '../src/view/viewModel.js';
import { buildChart, buildTask, MemoryStorage } from './fixtures.js';

const HOME_SCREEN_NOTICE = 'Add to Home Screen to keep charts in this browser';
const PHONE_ROW_MEDIUM = 48;

const fixtureChart = () =>
  buildChart([
    buildTask({ id: 'first' }),
    buildTask({ id: 'parent' }),
    buildTask({ id: 'child', parentId: 'parent' }),
    buildTask({ id: 'later', phaseId: 'phase-b' }),
  ]);

const sessionOn = (storage, { kept = true, standalone = false, onKeep = () => {} } = {}) =>
  new Session({
    locale: 'en-GB',
    saveFile: async () => {},
    writeClipboard: async () => {},
    projectStore: null,
    drafts: new DraftStore(storage),
    preferences: new Preferences(storage, PREFERENCE_DEFAULTS),
    confirmChoice: async () => null,
    baseUrl: 'http://localhost/',
    keepStorage: async () => {
      onKeep();
      if (kept instanceof Error) throw kept;
      return kept;
    },
    isStandalone: () => standalone,
  });

const openSession = (options = {}, storage = new MemoryStorage()) => {
  const session = sessionOn(storage, options);
  session.actions.createChart();
  session.actions.edit('Seed', () => fixtureChart());
  return session;
};

const settle = () => new Promise((resolve) => setTimeout(resolve));

const taskIds = (session) => session.store.state.chart.tasks.map((task) => task.id);

const newTaskId = (session, before) => taskIds(session).find((id) => !before.includes(id));

describe('shell class', () => {
  test('names the four classes and marks the two phone ones', () => {
    assert.deepEqual(SHELL_CLASSES, ['phone', 'short', 'tablet', 'wide']);
    assert.deepEqual(SHELL_CLASSES.filter(isPhoneShell), ['phone', 'short']);
    assert.equal(isPhoneShell(null), false);
  });

  test('rejects an unknown class loudly', () => {
    assert.equal(requireShellClass('short'), 'short');
    assert.throws(() => requireShellClass(''), RangeError);
    assert.throws(() => requireShellClass('desktop'), RangeError);
  });

  test('setShellClass stores the class and the view model uses phone metrics', () => {
    const session = openSession();
    session.actions.setShellClass('phone');
    const viewModel = buildViewModel(session.store.state);
    assert.equal(viewModel.shellClass, 'phone');
    assert.equal(viewModel.metrics.rowHeight, PHONE_ROW_MEDIUM);
    assert.equal(viewModel.rows[1].top, PHONE_ROW_MEDIUM);
  });

  test('setShellClass ignores the class it already has and refuses unknown ones', () => {
    const session = openSession();
    session.actions.setShellClass('tablet');
    const before = session.store.state;
    session.actions.setShellClass('tablet');
    assert.equal(session.store.state, before);
    assert.throws(() => session.actions.setShellClass('huge'), RangeError);
    assert.equal(session.store.state.shellClass, 'tablet');
  });
});

describe('collapse all', () => {
  test('lists every group, then every task with subtasks', () => {
    assert.deepEqual(collapsibleIds(fixtureChart()), ['phase-a', 'phase-b', 'parent']);
  });

  test('refuses a leaf task, an unknown id and a non-array', () => {
    const chart = fixtureChart();
    assert.deepEqual([...requireCollapsibleIds(chart, ['parent', 'phase-b'])], ['parent', 'phase-b']);
    assert.throws(() => requireCollapsibleIds(chart, ['first']), RangeError);
    assert.throws(() => requireCollapsibleIds(chart, ['ghost']), RangeError);
    assert.throws(() => requireCollapsibleIds(chart, 'parent'), TypeError);
  });

  test('setCollapsed replaces the collapsed set exactly', () => {
    const session = openSession();
    session.actions.toggleCollapsed('phase-a');
    session.actions.setCollapsed(collapsibleIds(session.store.state.chart));
    assert.deepEqual([...session.store.state.collapsedIds], ['phase-a', 'phase-b', 'parent']);
    session.actions.setCollapsed([]);
    assert.equal(session.store.state.collapsedIds.size, 0);
  });

  test('setCollapsed leaves the state alone when an id is unknown', () => {
    const session = openSession();
    session.actions.setCollapsed(['phase-a']);
    assert.throws(() => session.actions.setCollapsed(['phase-b', 'ghost']), RangeError);
    assert.deepEqual([...session.store.state.collapsedIds], ['phase-a']);
  });
});

describe('add task with placement', () => {
  test('select: true makes the new task the only selection', () => {
    const session = openSession();
    session.actions.selectTask('first');
    const before = taskIds(session);
    session.actions.addTask({ afterTaskId: 'parent', select: true });
    const added = newTaskId(session, before);
    assert.deepEqual(session.store.state.selection.ids, [added]);
    assert.equal(session.store.state.recentTaskId, added);
  });

  test('after a task goes after its whole subtree, as a sibling', () => {
    const session = openSession();
    const before = taskIds(session);
    session.actions.addTask({ afterTaskId: 'parent', select: true });
    const added = newTaskId(session, before);
    assert.deepEqual(taskIds(session), ['first', 'parent', 'child', added, 'later']);
    assert.equal(session.store.state.chart.tasks.find((task) => task.id === added).parentId, null);
  });

  test('without select the selection stays as it was', () => {
    const session = openSession();
    session.actions.selectTask('first');
    session.actions.addTask({ phaseId: 'phase-b' });
    assert.deepEqual(session.store.state.selection.ids, ['first']);
  });

  test('expands the collapsed parents of the new task', () => {
    const session = openSession();
    session.actions.setCollapsed(['parent']);
    session.actions.addTask({ afterTaskId: 'child', select: true });
    assert.equal(session.store.state.collapsedIds.has('parent'), false);
  });

  test('refuses unknown places, two places and unknown options', () => {
    const session = openSession();
    const chart = session.store.state.chart;
    assert.throws(() => session.actions.addTask({ afterTaskId: 'ghost' }), RangeError);
    assert.throws(() => session.actions.addTask({ parentId: 'ghost' }), RangeError);
    assert.throws(() => session.actions.addTask({ phaseId: 'ghost' }), RangeError);
    assert.throws(() => session.actions.addTask({ afterTaskId: 'first', phaseId: 'phase-a' }), RangeError);
    assert.throws(() => session.actions.addTask({ after: 'first' }), RangeError);
    assert.throws(() => session.actions.addTask({ phaseId: 'phase-a', select: 'yes' }), TypeError);
    assert.equal(session.store.state.chart, chart);
  });

  test('the toolbar rule without arguments is unchanged', () => {
    const session = openSession();
    session.actions.selectTask('first');
    session.actions.addTask();
    const added = session.store.state.recentTaskId;
    assert.equal(session.store.state.chart.tasks.find((task) => task.id === added).parentId, 'first');
    assert.deepEqual(session.store.state.selection.ids, ['first']);
  });
});

describe('keeping drafts in this browser', () => {
  const homeNotices = (session) =>
    session.store.state.notices.filter((notice) => notice.title === HOME_SCREEN_NOTICE);

  const phoneSession = (options, storage) => {
    const session = sessionOn(storage ?? new MemoryStorage(), options);
    session.actions.setShellClass('phone');
    session.actions.createChart();
    return session;
  };

  test('offers Home Screen once on a phone when storage is not kept', async () => {
    const storage = new MemoryStorage();
    const session = phoneSession({ kept: false }, storage);
    await settle();
    const [notice] = homeNotices(session);
    assert.equal(notice.tone, 'info');
    assert.deepEqual(notice.actions, [{ id: 'export', label: 'Export' }]);
    const later = phoneSession({ kept: false }, storage);
    await settle();
    assert.equal(homeNotices(later).length, 0);
  });

  test('asks for storage only once per session', async () => {
    let asked = 0;
    const session = phoneSession({ onKeep: () => (asked += 1) });
    session.actions.edit('Seed', () => fixtureChart());
    session.actions.addTask({ phaseId: 'phase-a' });
    await settle();
    assert.equal(asked, 1);
  });

  test('stays quiet when storage is kept, when standalone, and off the phone', async () => {
    const kept = phoneSession({ kept: true });
    const standalone = phoneSession({ kept: false, standalone: true });
    const tablet = sessionOn(new MemoryStorage(), { kept: false });
    tablet.actions.setShellClass('tablet');
    tablet.actions.createChart();
    await settle();
    for (const session of [kept, standalone, tablet]) assert.equal(homeNotices(session).length, 0);
  });

  test('asks for storage only in the phone classes', async () => {
    let asked = 0;
    const storage = new MemoryStorage();
    for (const shellClass of ['tablet', 'wide']) {
      const session = sessionOn(storage, { kept: new Error('no storage'), onKeep: () => (asked += 1) });
      session.actions.setShellClass(shellClass);
      session.actions.createChart();
      session.actions.edit('Seed', () => fixtureChart());
      await settle();
      assert.equal(session.store.state.notices.length, 0);
    }
    assert.equal(asked, 0);
    const later = sessionOn(storage, { onKeep: () => (asked += 1) });
    later.actions.setShellClass('wide');
    later.actions.createChart();
    later.actions.setShellClass('phone');
    later.actions.edit('Seed', () => fixtureChart());
    await settle();
    assert.equal(asked, 1);
  });

  test('reports a failed storage request', async () => {
    const session = phoneSession({ kept: new Error('denied') });
    await settle();
    assert.ok(session.store.state.notices.some((notice) => notice.title === 'Storage not kept'));
  });

  test('a session needs the storage functions', () => {
    assert.throws(
      () =>
        new Session({
          locale: 'en-GB',
          saveFile: async () => {},
          writeClipboard: async () => {},
          projectStore: null,
          drafts: new DraftStore(new MemoryStorage()),
          preferences: new Preferences(new MemoryStorage(), PREFERENCE_DEFAULTS),
          confirmChoice: async () => null,
          baseUrl: 'http://localhost/',
        }),
      TypeError,
    );
  });
});
