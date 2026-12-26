import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DECLINED_SAVE, FileSaveError, chartFile, createFileSaver } from '../src/persistence/fileTransfer.js';
import { buildChart, buildTask } from './fixtures.js';

const FILE = Object.freeze({ filename: 'plan.csv', text: 'a,b\r\n', mediaType: 'text/csv' });

describe('file saver', () => {
  test('inside the web app viewer it offers the file through the downloads capability', async () => {
    const saved = [];
    const save = createFileSaver({ claude: { use: async (name) => (name === 'downloads' ? { save: async (request) => saved.push(request) } : null) } });
    await save(FILE);
    assert.deepEqual(saved, [{ filename: 'plan.csv', data: 'a,b\r\n' }]);
  });

  test('a declined or unavailable save rejects with its code', async () => {
    const declining = createFileSaver({
      claude: { use: async () => ({ save: async () => Promise.reject({ code: DECLINED_SAVE, message: 'no' }) }) },
    });
    await assert.rejects(declining(FILE), (error) => error instanceof FileSaveError && error.code === DECLINED_SAVE);
    const missing = createFileSaver({ claude: { use: async () => null } });
    await assert.rejects(missing(FILE), (error) => error instanceof FileSaveError && error.code === 'unavailable');
  });

  test('a chart file is its canonical JSON', () => {
    const chart = buildChart([buildTask()]);
    const file = chartFile(chart, 'plan.json');
    assert.equal(file.filename, 'plan.json');
    assert.equal(file.mediaType, 'application/json');
    assert.deepEqual(JSON.parse(file.text).tasks.length, chart.tasks.length);
  });
});
