import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { PREFERENCE_DEFAULTS, Session } from '../src/app/session.js';
import { updateTask } from '../src/domain/chartEdits.js';
import { serializeChart } from '../src/domain/chartSchema.js';
import { DraftStore } from '../src/persistence/draftStore.js';
import { Preferences } from '../src/persistence/preferences.js';
import { CLOUD_COLLECTION, STORE_KINDS, createCloudStore } from '../src/persistence/projectStore.js';
import { MemoryStorage, buildChart, buildTask } from './fixtures.js';

const BASE_URL = 'http://localhost/';
const FILE = 'plan.json';
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const FIXED_NOW = new Date('2026-11-19T10:00:00Z');
const chart = buildChart([buildTask({ id: 'a' })], { id: 'plan-chart' });
const renamed = (name) => updateTask(chart, 'a', { name });
const REPORTED_PROBLEMS = 2;
const settle = () => new Promise((resolve) => setTimeout(resolve));

const snapshotOf = (changes) => ({ docChanges: () => changes });
const changeOf = (type, id, data, hasPendingWrites = false) => ({
  type,
  doc: { id, data: () => data, metadata: { hasPendingWrites } },
});

describe('cloud store live changes', () => {
  const watched = () => {
    let listener = null;
    let failure = null;
    const db = {
      collection: (path) => {
        assert.equal(path, CLOUD_COLLECTION);
        return {
          onSnapshot: (next, error) => {
            listener = next;
            failure = error;
            return () => {};
          },
        };
      },
    };
    const heard = [];
    const errors = [];
    createCloudStore({ db, now: () => FIXED_NOW, writer: 'me' }).watch({
      onChange: (file, saved) => heard.push({ file, name: saved.chart.tasks[0].name, savedAt: saved.savedAt }),
      onError: (error) => errors.push(error),
    });
    return { heard, errors, emit: (changes) => listener(snapshotOf(changes)), fail: (code) => failure({ code }) };
  };

  const body = (name, writer) => ({
    chart: serializeChart(renamed(name)),
    base: 'rev-1',
    savedAt: FIXED_NOW.toISOString(),
    writer,
  });

  test('reports saves from other devices and skips its own, pending and removed ones', () => {
    const { heard, emit } = watched();
    emit([
      changeOf('modified', 'plan', body('Elsewhere', 'other')),
      changeOf('modified', 'plan', body('Mine', 'me')),
      changeOf('modified', 'plan', body('Pending', 'other'), true),
      changeOf('removed', 'plan', body('Gone', 'other')),
    ]);
    assert.deepEqual(heard, [{ file: FILE, name: 'Elsewhere', savedAt: FIXED_NOW.toISOString() }]);
  });

  test('an unreadable document or a dead subscription is reported, not swallowed', () => {
    const { heard, errors, emit, fail } = watched();
    emit([changeOf('added', 'plan', { chart: '{', base: 'rev-1' })]);
    fail('revoked');
    assert.equal(heard.length, 0);
    assert.equal(errors.length, REPORTED_PROBLEMS);
    assert.match(errors[1].message, /revoked/);
  });

  test('a cloud store needs a writer id', () => {
    assert.throws(() => createCloudStore({ db: {}, now: () => FIXED_NOW, writer: '' }), TypeError);
  });
});

describe('session live sync', () => {
  const catalog = JSON.stringify({ format: 'waterfall-catalog', version: 1, projects: [FILE] });

  const withFiles = async (run) => {
    const original = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const path = new URL(url).pathname;
      if (path === '/projects/index.json') return new Response(catalog, { status: HTTP_OK });
      if (path === `/projects/${FILE}`) return new Response(serializeChart(chart), { status: HTTP_OK });
      return new Response(null, { status: HTTP_NOT_FOUND });
    };
    try {
      await run();
    } finally {
      globalThis.fetch = original;
    }
  };

  const liveSession = (write = async (file, saved, base) => base) => {
    const watchers = [];
    const store = {
      kind: STORE_KINDS.cloud,
      overrides: async () => ({ overrides: new Map(), failures: [] }),
      write,
      watch: (handlers) => {
        watchers.push(handlers);
        return () => {};
      },
    };
    const storage = new MemoryStorage();
    const session = new Session({
      locale: 'en-GB',
      saveFile: async () => {},
      writeClipboard: async () => {},
      projectStore: store,
      drafts: new DraftStore(storage),
      preferences: new Preferences(storage, PREFERENCE_DEFAULTS),
      confirmChoice: async () => null,
      baseUrl: BASE_URL,
      keepStorage: async () => true,
      isStandalone: () => false,
    });
    return { session, watchers };
  };

  const remote = (name) => ({ chart: renamed(name), base: 'rev-1', writer: 'other', savedAt: FIXED_NOW.toISOString() });

  test('watches once and shows a save from another device in the open chart', async () => {
    await withFiles(async () => {
      const { session, watchers } = liveSession();
      await session.start();
      assert.equal(watchers.length, 1);
      watchers[0].onChange(FILE, remote('From the laptop'));
      assert.equal(session.store.state.chart.tasks[0].name, 'From the laptop');
      assert.equal(session.store.state.history.undoLabel, null);
      assert.equal(session.store.state.notices.at(-1).title, 'Updated from another device');
    });
  });

  test('the same content changes nothing', async () => {
    await withFiles(async () => {
      const { session, watchers } = liveSession();
      await session.start();
      const before = session.store.state;
      watchers[0].onChange(FILE, { ...remote('x'), chart });
      assert.equal(session.store.state, before);
    });
  });

  test('a remote save arriving while this device saves keeps this version and says so', async () => {
    await withFiles(async () => {
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      const { session, watchers } = liveSession(async (file, saved, base) => {
        await gate;
        return base;
      });
      await session.start();
      session.actions.edit('Rename', (current) => updateTask(current, 'a', { name: 'Here' }));
      watchers[0].onChange(FILE, remote('There'));
      assert.equal(session.store.state.chart.tasks[0].name, 'Here');
      assert.equal(session.store.state.notices.at(-1).title, 'Edited on another device');
      release();
      await settle();
      assert.equal(session.store.state.document.status, 'saved');
    });
  });

  test('a lost subscription posts an error', async () => {
    await withFiles(async () => {
      const { session, watchers } = liveSession();
      await session.start();
      watchers[0].onError(new Error('Live updates stopped (revoked)'));
      assert.equal(session.store.state.notices.at(-1).title, 'Live updates stopped');
    });
  });
});
