import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { sectionRows } from '../src/view/listSections.js';

const phaseRow = (id) => ({ kind: 'phase', id });
const taskRow = (id) => ({ kind: 'task', id });

describe('phone list sections', () => {
  test('open a section at every group row and keep its tasks in order', () => {
    const rows = [phaseRow('plan'), taskRow('a'), taskRow('b'), phaseRow('build'), phaseRow('ship'), taskRow('c')];
    const sections = sectionRows(rows);
    assert.deepEqual(
      sections.map((section) => [section.id, section.rows.map((row) => row.id)]),
      [
        ['plan', ['plan', 'a', 'b']],
        ['build', ['build']],
        ['ship', ['ship', 'c']],
      ],
    );
  });

  test('return no sections for no rows', () => {
    assert.deepEqual(sectionRows([]), []);
  });

  test('reject a task row before any group row', () => {
    assert.throws(() => sectionRows([taskRow('a'), phaseRow('plan')]), RangeError);
  });
});
