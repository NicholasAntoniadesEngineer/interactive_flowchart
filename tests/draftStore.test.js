import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DraftStore, DraftStoreError } from '../src/persistence/draftStore.js';
import { MemoryStorage, buildChart, buildTask } from './fixtures.js';

describe('DraftStore', () => {
  const chart = buildChart([buildTask({ id: 'a' })]);
  const origin = { kind: 'repository', file: 'test.json', revision: 'abc' };

  test('writes, reads and removes drafts', () => {
    const store = new DraftStore(new MemoryStorage());
    store.write('repository:test.json', chart, origin);
    assert.deepEqual(store.read('repository:test.json').chart, chart);
    assert.deepEqual(store.read('repository:test.json').origin, origin);
    store.remove('repository:test.json');
    assert.equal(store.read('repository:test.json'), null);
  });

  test('lists corrupt entries as failures instead of dropping them', () => {
    const storage = new MemoryStorage();
    storage.setItem('waterfall:draft:broken', '{');
    storage.setItem('unrelated', 'value');
    const store = new DraftStore(storage);
    store.write('repository:test.json', chart, origin);
    const { records, failures } = store.list();
    assert.equal(records.length, 1);
    assert.equal(failures.length, 1);
    assert.ok(failures[0] instanceof DraftStoreError);
  });
});
