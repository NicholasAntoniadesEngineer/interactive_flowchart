import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DocumentLibrary, repositoryKey } from '../src/app/documentLibrary.js';
import { ProjectSaver } from '../src/app/projectSaver.js';
import { PREFERENCE_DEFAULTS, Session } from '../src/app/session.js';
import { updateTask } from '../src/domain/chartEdits.js';
import { parseChartText, serializeChart } from '../src/domain/chartSchema.js';
import { DraftStore } from '../src/persistence/draftStore.js';
import { Preferences } from '../src/persistence/preferences.js';
import { chartRevision } from '../src/persistence/projectCatalog.js';
import {
  CLOUD_COLLECTION,
  ProjectConflictError,
  ProjectStoreError,
  STORE_KINDS,
  STORE_PROBE,
  STORE_PROBE_PATH,
  cloudDocumentId,
  createCloudStore,
  createFileStore,
  openProjectStore,
} from '../src/persistence/projectStore.js';
import { MemoryStorage, buildChart, buildTask } from './fixtures.js';

const BASE_URL = 'http://localhost/';
const FILE = 'plan.json';
const FIRST_TAG = '"tag-1"';
const SECOND_TAG = '"tag-2"';
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_SERVER_ERROR = 500;
const FIXED_NOW = new Date('2026-11-19T10:00:00Z');
const chart = buildChart([buildTask({ id: 'a' })], { id: 'plan-chart' });
const renamed = (name) => updateTask(chart, 'a', { name });

const reply = (status, body = '', headers = {}) =>
  new Response(status === HTTP_OK || status === HTTP_CONFLICT || status === HTTP_NOT_FOUND ? body : null, {
    status,
    headers,
  });

const recordingFetch = (answer) => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    return answer(String(url), options, calls.length);
  };
  return { calls, fetchImpl };
};

const fakeDb = (seed = {}) => {
  const documents = new Map(Object.entries(seed));
  const writes = [];
  const db = {
    collection: (collection) => ({
      doc: (id) => ({
        get: async () => {
          const path = `${collection}/${id}`;
          return { exists: documents.has(path), data: () => documents.get(path) };
        },
        set: async (data) => {
          const path = `${collection}/${id}`;
          writes.push({ path, data });
          documents.set(path, data);
        },
      }),
    }),
  };
  return { db, documents, writes };
};

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
};

describe('file store', () => {
  test('writes the serialized chart with the saved version and returns the new one', async () => {
    const { calls, fetchImpl } = recordingFetch(() => reply(HTTP_OK, '{}', { ETag: SECOND_TAG }));
    const store = createFileStore({ baseUrl: BASE_URL, fetchImpl });
    assert.equal(store.kind, STORE_KINDS.files);
    assert.equal(await store.write(FILE, chart, FIRST_TAG), SECOND_TAG);
    assert.equal(calls[0].url, `${BASE_URL}projects/${FILE}`);
    assert.equal(calls[0].options.method, 'PUT');
    assert.equal(calls[0].options.headers['If-Match'], FIRST_TAG);
    assert.equal(calls[0].options.body, serializeChart(chart));
  });

  test('a changed file on disk is a conflict carrying the version on disk', async () => {
    const { fetchImpl } = recordingFetch(() => reply(HTTP_CONFLICT, '{}', { ETag: SECOND_TAG }));
    const store = createFileStore({ baseUrl: BASE_URL, fetchImpl });
    await assert.rejects(store.write(FILE, chart, FIRST_TAG), (error) => {
      assert.ok(error instanceof ProjectConflictError);
      assert.equal(error.base, SECOND_TAG);
      return true;
    });
  });

  test('refuses to write without a saved version, and reports a failed or untagged reply', async () => {
    const { calls, fetchImpl } = recordingFetch((url, options, count) =>
      count === 1 ? reply(HTTP_SERVER_ERROR) : reply(HTTP_OK, '{}'),
    );
    const store = createFileStore({ baseUrl: BASE_URL, fetchImpl });
    await assert.rejects(store.write(FILE, chart, null), ProjectStoreError);
    assert.equal(calls.length, 0);
    await assert.rejects(store.write(FILE, chart, FIRST_TAG), ProjectStoreError);
    await assert.rejects(store.write(FILE, chart, FIRST_TAG), ProjectStoreError);
  });
});

describe('cloud store', () => {
  test('saves one document per project file with the chart, its base and the time', async () => {
    const { db, writes } = fakeDb();
    const store = createCloudStore({ db, now: () => FIXED_NOW, writer: 'me' });
    assert.equal(store.kind, STORE_KINDS.cloud);
    assert.equal(await store.write(FILE, chart, 'rev-1'), 'rev-1');
    assert.deepEqual(writes, [
      {
        path: `${CLOUD_COLLECTION}/plan`,
        data: { chart: serializeChart(chart), base: 'rev-1', savedAt: FIXED_NOW.toISOString(), writer: 'me' },
      },
    ]);
  });

  test('reads saved copies back and reports an unreadable one without hiding the rest', async () => {
    const { db } = fakeDb({
      [`${CLOUD_COLLECTION}/plan`]: { chart: serializeChart(renamed('Saved')), base: 'rev-1' },
      [`${CLOUD_COLLECTION}/broken`]: { chart: '{', base: 'rev-1' },
    });
    const store = createCloudStore({ db, now: () => FIXED_NOW, writer: 'me' });
    const { overrides, failures } = await store.overrides([
      { file: FILE },
      { file: 'broken.json' },
      { file: 'untouched.json' },
    ]);
    assert.deepEqual([...overrides.keys()], [FILE]);
    assert.equal(overrides.get(FILE).chart.tasks[0].name, 'Saved');
    assert.equal(overrides.get(FILE).base, 'rev-1');
    assert.equal(failures.length, 1);
    assert.ok(failures[0] instanceof ProjectStoreError);
  });

  test('document ids drop the .json suffix and refuse other names', () => {
    assert.equal(cloudDocumentId('lara-finance-app.json'), 'lara-finance-app');
    assert.throws(() => cloudDocumentId('notes.txt'), ProjectStoreError);
  });
});

describe('opening a project store', () => {
  test('a page inside the web app viewer uses its database', async () => {
    const { db } = fakeDb();
    const { calls, fetchImpl } = recordingFetch(() => reply(HTTP_NOT_FOUND));
    const store = await openProjectStore({ baseUrl: BASE_URL, host: { claude: { use: async () => db } }, fetchImpl });
    assert.equal(store.kind, STORE_KINDS.cloud);
    assert.equal(calls.length, 0);
  });

  test('a viewer without a database gets no store', async () => {
    const { fetchImpl } = recordingFetch(() => reply(HTTP_NOT_FOUND));
    assert.equal(
      await openProjectStore({ baseUrl: BASE_URL, host: { claude: { use: async () => null } }, fetchImpl }),
      null,
    );
  });

  test('the planner server answers the probe and gets the file store', async () => {
    const { calls, fetchImpl } = recordingFetch(() => reply(HTTP_OK, JSON.stringify(STORE_PROBE)));
    const store = await openProjectStore({ baseUrl: BASE_URL, host: {}, fetchImpl });
    assert.equal(store.kind, STORE_KINDS.files);
    assert.equal(calls[0].url, `${BASE_URL}${STORE_PROBE_PATH}`);
  });

  test('a plain static host gets no store', async () => {
    for (const answer of [() => reply(HTTP_NOT_FOUND), () => reply(HTTP_OK, '<html>'), () => reply(HTTP_OK, '{}')]) {
      const { fetchImpl } = recordingFetch(answer);
      assert.equal(await openProjectStore({ baseUrl: BASE_URL, host: {}, fetchImpl }), null);
    }
  });
});

describe('project saver', () => {
  test('saves one write at a time and only the latest chart queued behind it', async () => {
    const gates = [deferred(), deferred()];
    const written = [];
    const store = {
      write: async (file, saved, base) => {
        written.push({ name: saved.tasks[0].name, base });
        await gates[written.length - 1].promise;
        return `${base}+`;
      },
    };
    const saved = [];
    const saver = new ProjectSaver(store, { onSaved: (file) => saved.push(file), onFailed: assert.fail });
    saver.setBase(FILE, 'v');
    const run = saver.save(FILE, renamed('One'));
    saver.save(FILE, renamed('Two'));
    saver.save(FILE, renamed('Three'));
    assert.equal(saver.isBusy(FILE), true);
    gates[0].resolve();
    await Promise.resolve();
    gates[1].resolve();
    await run;
    assert.deepEqual(written, [
      { name: 'One', base: 'v' },
      { name: 'Three', base: 'v+' },
    ]);
    assert.deepEqual(saved, [FILE]);
    assert.equal(saver.isBusy(FILE), false);
    assert.equal(saver.baseOf(FILE), 'v++');
  });

  test('a failed write hands back the newest chart and the error', async () => {
    const gate = deferred();
    const problem = new Error('offline');
    const store = {
      write: async () => {
        await gate.promise;
        throw problem;
      },
    };
    const failed = [];
    const saver = new ProjectSaver(store, {
      onSaved: assert.fail,
      onFailed: (file, latest, error) => failed.push({ file, name: latest.tasks[0].name, error }),
    });
    const run = saver.save(FILE, renamed('One'));
    saver.save(FILE, renamed('Two'));
    gate.resolve();
    await run;
    assert.deepEqual(failed, [{ file: FILE, name: 'Two', error: problem }]);
  });

  test('refuses to start without a store or callbacks', () => {
    assert.throws(() => new ProjectSaver(null, { onSaved() {}, onFailed() {} }), TypeError);
    assert.throws(() => new ProjectSaver({ write() {} }, { onSaved() {} }), TypeError);
  });
});

describe('document library with a project store', () => {
  const libraryWithStore = (storage = new MemoryStorage()) => {
    const library = new DocumentLibrary(new DraftStore(storage));
    library.attachStore(STORE_KINDS.files);
    library.setRepositoryProjects([{ file: FILE, chart, revision: 'rev-1' }]);
    return library;
  };

  test('opens a project as saved and saves edits straight through', () => {
    const library = libraryWithStore();
    const { document, origin } = library.resolve(repositoryKey(FILE));
    assert.equal(document.status, 'saved');
    assert.equal(document.store, STORE_KINDS.files);
    const saving = library.save(document, origin, renamed('Edited'));
    assert.equal(saving.status, 'saving');
    assert.equal(library.repositoryProject(FILE).chart.tasks[0].name, 'Edited');
    assert.equal(library.entries().library[0].hasDraft, false);
  });

  test('drafts on the current file can be promoted; drafts on an older file cannot', () => {
    const storage = new MemoryStorage();
    const drafts = new DraftStore(storage);
    drafts.write(repositoryKey(FILE), renamed('Browser edit'), { kind: 'repository', file: FILE, revision: 'rev-1' });
    assert.deepEqual(
      libraryWithStore(storage)
        .promotableDrafts()
        .map((record) => record.chart.tasks[0].name),
      ['Browser edit'],
    );
    drafts.write(repositoryKey(FILE), renamed('Old edit'), { kind: 'repository', file: FILE, revision: 'rev-0' });
    assert.deepEqual(libraryWithStore(storage).promotableDrafts(), []);
  });

  test('keepDraft holds a failed save in the browser', () => {
    const library = libraryWithStore();
    const { document, origin } = library.resolve(repositoryKey(FILE));
    const kept = library.keepDraft(document, origin, renamed('Unsaved'));
    assert.equal(kept.status, 'draft');
    assert.equal(library.resolve(repositoryKey(FILE)).chart.tasks[0].name, 'Unsaved');
  });

  test('attachStore needs a kind', () => {
    assert.throws(() => new DocumentLibrary(new DraftStore(new MemoryStorage())).attachStore(''), TypeError);
  });
});

describe('session with a project store', () => {
  const catalog = JSON.stringify({ format: 'waterfall-catalog', version: 1, projects: [FILE] });

  const withFiles = async (run) => {
    const original = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const path = new URL(url).pathname;
      if (path === '/projects/index.json') return reply(HTTP_OK, catalog);
      if (path === `/projects/${FILE}`) return reply(HTTP_OK, serializeChart(chart), { ETag: FIRST_TAG });
      return reply(HTTP_NOT_FOUND);
    };
    try {
      await run();
    } finally {
      globalThis.fetch = original;
    }
  };

  const sessionWith = (projectStore, storage = new MemoryStorage()) =>
    new Session({
      locale: 'en-GB',
      saveFile: async () => {},
      writeClipboard: async () => {},
      projectStore,
      drafts: new DraftStore(storage),
      preferences: new Preferences(storage, PREFERENCE_DEFAULTS),
      confirmChoice: async () => null,
      baseUrl: BASE_URL,
      keepStorage: async () => true,
      isStandalone: () => false,
    });

  const recordingStore = (kind, overrides = new Map()) => {
    const writes = [];
    const store = {
      kind,
      overrides: async () => ({ overrides, failures: [] }),
      write: async (file, saved, base) => {
        writes.push({ file, name: saved.tasks[0].name, base });
        return `${base}+`;
      },
    };
    return { store, writes };
  };

  test('an edit is written to the project file and the status ends as saved', async () => {
    await withFiles(async () => {
      const { store, writes } = recordingStore(STORE_KINDS.files);
      const session = sessionWith(store);
      await session.start();
      assert.equal(session.store.state.document.status, 'saved');
      session.actions.edit('Rename', (current) => updateTask(current, 'a', { name: 'Moved' }));
      assert.equal(session.store.state.document.status, 'saving');
      await new Promise((resolve) => setTimeout(resolve));
      assert.deepEqual(writes, [{ file: FILE, name: 'Moved', base: FIRST_TAG }]);
      assert.equal(session.store.state.document.status, 'saved');
      assert.notEqual(session.store.state.document.savedAt, null);
    });
  });

  test('a saved copy in the web app replaces the published file', async () => {
    await withFiles(async () => {
      const revision = await chartRevision(chart);
      const overrides = new Map([[FILE, { chart: renamed('From the phone'), base: revision }]]);
      const { store } = recordingStore(STORE_KINDS.cloud, overrides);
      const session = sessionWith(store);
      await session.start();
      assert.equal(session.store.state.chart.tasks[0].name, 'From the phone');
      assert.equal(session.store.state.notices.length, 0);
    });
  });

  test('a saved copy older than the published file is kept and the change is announced', async () => {
    await withFiles(async () => {
      const overrides = new Map([[FILE, { chart: renamed('From the phone'), base: 'older' }]]);
      const { store } = recordingStore(STORE_KINDS.cloud, overrides);
      const session = sessionWith(store);
      await session.start();
      assert.equal(session.store.state.chart.tasks[0].name, 'From the phone');
      assert.equal(session.store.state.notices[0].title, 'Published plan changed');
    });
  });

  test('browser drafts from before are saved to the project and announced', async () => {
    await withFiles(async () => {
      const storage = new MemoryStorage();
      const revision = await chartRevision(chart);
      new DraftStore(storage).write(repositoryKey(FILE), renamed('Old browser edit'), {
        kind: 'repository',
        file: FILE,
        revision,
      });
      const { store, writes } = recordingStore(STORE_KINDS.files);
      const session = sessionWith(store, storage);
      await session.start();
      await new Promise((resolve) => setTimeout(resolve));
      assert.deepEqual(writes, [{ file: FILE, name: 'Old browser edit', base: FIRST_TAG }]);
      assert.equal(session.store.state.chart.tasks[0].name, 'Old browser edit');
      assert.equal(session.store.state.notices[0].title, 'Browser edits saved');
      assert.equal(new DraftStore(storage).read(repositoryKey(FILE)), null);
    });
  });

  test('a file changed on disk keeps the edit in the browser and offers both ways out', async () => {
    await withFiles(async () => {
      const storage = new MemoryStorage();
      const store = {
        kind: STORE_KINDS.files,
        overrides: async () => ({ overrides: new Map(), failures: [] }),
        write: async () => {
          throw new ProjectConflictError(FILE, SECOND_TAG);
        },
      };
      const session = sessionWith(store, storage);
      await session.start();
      session.actions.edit('Rename', (current) => updateTask(current, 'a', { name: 'Mine' }));
      await new Promise((resolve) => setTimeout(resolve));
      const notice = session.store.state.notices.at(-1);
      assert.equal(notice.title, 'File changed on disk');
      assert.deepEqual(
        notice.actions.map((action) => action.label),
        ['Load the file', 'Keep mine'],
      );
      const kept = new DraftStore(storage).read(repositoryKey(FILE));
      assert.equal(parseChartText(serializeChart(kept.chart)).tasks[0].name, 'Mine');
      assert.equal(session.store.state.document.status, 'draft');
    });
  });

  test('the session refuses a store without write', () => {
    assert.throws(() => sessionWith({ kind: STORE_KINDS.files }), TypeError);
    assert.throws(() => sessionWith(undefined), TypeError);
  });
});
