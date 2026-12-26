import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { paginateRows } from '../src/view/print/paginate.js';

const CAPACITY = 100;
const FIRST_CAPACITY = 60;
const ROW_HEIGHT = 20;
const TALL_HEIGHT = 250;
const GROUP_ID = 'g';

const group = { kind: 'phase', id: GROUP_ID };
const taskRow = (id, height = ROW_HEIGHT) => ({ kind: 'task', id, phaseId: GROUP_ID, height });
const continuationOf = () => group;
const heightOf = (row) => row.height ?? ROW_HEIGHT;

const paginate = (rows) =>
  paginateRows({ rows, heightOf, continuationOf, firstCapacity: FIRST_CAPACITY, capacity: CAPACITY });

const idsOf = (pages) => pages.map((entries) => entries.map((entry) => entry.row.id));

describe('paginateRows', () => {
  test('fills pages up to their capacity', () => {
    const pages = paginate([group, taskRow('a'), taskRow('b'), taskRow('c'), taskRow('d')]);
    assert.deepEqual(idsOf(pages), [
      [GROUP_ID, 'a', 'b'],
      [GROUP_ID, 'c', 'd'],
    ]);
    assert.ok(pages.flat().every((entry) => !entry.oversize));
  });

  test('puts a row taller than a page on its own page and marks it', () => {
    const rows = [group, taskRow('a'), taskRow('tall', TALL_HEIGHT), taskRow('b')];
    const pages = paginate(rows);
    assert.deepEqual(idsOf(pages), [
      [GROUP_ID, 'a'],
      [GROUP_ID, 'tall'],
      [GROUP_ID, 'b'],
    ]);
    const tall = pages.flat().find((entry) => entry.row.id === 'tall');
    assert.equal(tall.oversize, true);
    assert.equal(pages.flat().filter((entry) => entry.oversize).length, 1);
    assert.equal(pages[1][0].continued, true);
  });

  test('ends cleanly when the last row is taller than a page', () => {
    const pages = paginate([group, taskRow('tall', TALL_HEIGHT)]);
    assert.deepEqual(idsOf(pages), [[GROUP_ID], [GROUP_ID, 'tall']]);
    assert.ok(pages.every((entries) => entries.length > 0));
  });
});
