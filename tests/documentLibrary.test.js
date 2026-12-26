import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DocumentLibrary, localKey, repositoryKey } from '../src/app/documentLibrary.js';
import { updateTask } from '../src/domain/chartEdits.js';
import { DraftStore } from '../src/persistence/draftStore.js';
import { MemoryStorage, buildChart, buildTask } from './fixtures.js';

const FILE = 'test.json';
const repositoryChart = buildChart([buildTask({ id: 'a' })], { id: 'repo-chart' });

const createLibrary = (revision = 'rev-1') => {
  const library = new DocumentLibrary(new DraftStore(new MemoryStorage()));
  library.setRepositoryProjects([{ file: FILE, chart: repositoryChart, revision }]);
  return library;
};

describe('DocumentLibrary', () => {
  test('opens an untouched repository project as repository status', () => {
    const resolved = createLibrary().resolve(repositoryKey(FILE));
    assert.equal(resolved.document.status, 'repository');
    assert.deepEqual(resolved.chart, repositoryChart);
  });

  test('saving an edit creates a draft and reverting it removes the draft', () => {
    const library = createLibrary();
    const { document, origin } = library.resolve(repositoryKey(FILE));
    const edited = updateTask(repositoryChart, 'a', { name: 'Renamed' });
    assert.equal(library.save(document, origin, edited).status, 'draft');
    assert.equal(library.resolve(repositoryKey(FILE)).chart.tasks[0].name, 'Renamed');
    assert.equal(library.save(document, origin, repositoryChart).status, 'repository');
    assert.equal(library.entries().library[0].hasDraft, false);
  });

  test('a draft on an older repository revision is a conflict', () => {
    const storage = new MemoryStorage();
    const before = new DocumentLibrary(new DraftStore(storage));
    before.setRepositoryProjects([{ file: FILE, chart: repositoryChart, revision: 'rev-1' }]);
    const { document, origin } = before.resolve(repositoryKey(FILE));
    before.save(document, origin, updateTask(repositoryChart, 'a', { name: 'Draft' }));

    const after = new DocumentLibrary(new DraftStore(storage));
    after.setRepositoryProjects([{ file: FILE, chart: repositoryChart, revision: 'rev-2' }]);
    assert.equal(after.resolve(repositoryKey(FILE)).document.status, 'conflict');
  });

  test('publishing the exported draft over the repository file clears the draft', () => {
    const storage = new MemoryStorage();
    const before = new DocumentLibrary(new DraftStore(storage));
    before.setRepositoryProjects([{ file: FILE, chart: repositoryChart, revision: 'rev-1' }]);
    const { document, origin } = before.resolve(repositoryKey(FILE));
    const edited = updateTask(repositoryChart, 'a', { name: 'Published' });
    before.save(document, origin, edited);

    const after = new DocumentLibrary(new DraftStore(storage));
    after.setRepositoryProjects([{ file: FILE, chart: edited, revision: 'rev-2' }]);
    assert.equal(after.resolve(repositoryKey(FILE)).document.status, 'repository');
    assert.equal(after.entries().library[0].hasDraft, false);
  });

  test('a draft whose file left the catalog is reported as an orphan', () => {
    const storage = new MemoryStorage();
    const before = new DocumentLibrary(new DraftStore(storage));
    before.setRepositoryProjects([{ file: FILE, chart: repositoryChart, revision: 'rev-1' }]);
    const { document, origin } = before.resolve(repositoryKey(FILE));
    before.save(document, origin, updateTask(repositoryChart, 'a', { name: 'Orphan' }));

    const after = new DocumentLibrary(new DraftStore(storage));
    after.setRepositoryProjects([]);
    assert.equal(after.entries().orphans.length, 1);
  });

  test('lists local charts after repository projects', () => {
    const library = createLibrary();
    const local = buildChart([], { id: 'local-chart', title: 'Local' });
    library.save({ key: localKey(local.id), kind: 'local' }, { kind: 'local' }, local);
    assert.deepEqual(
      library.entries().library.map((entry) => entry.kind),
      ['repository', 'local'],
    );
    assert.equal(library.repositoryFileForChart('repo-chart'), FILE);
  });
});
