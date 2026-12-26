import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { missingStylesheets, requireStylesheets } from '../src/view/shell/stylesheets.js';

const LOADED_SHEET = Object.freeze({});

const link = (href, sheet = LOADED_SHEET) => ({ sheet, getAttribute: (name) => (name === 'href' ? href : null) });

const fakeWindow = ({ links, readyState }) => {
  const target = new EventTarget();
  const document = { readyState, querySelectorAll: () => links };
  return { document, addEventListener: target.addEventListener.bind(target), fire: () => target.dispatchEvent(new Event('load')) };
};

const settled = async (promise) => {
  let state = 'pending';
  promise.then(
    () => (state = 'resolved'),
    () => (state = 'rejected'),
  );
  await new Promise((resolve) => setTimeout(resolve));
  return state;
};

describe('stylesheets before boot', () => {
  test('lists the stylesheets that have no sheet yet', () => {
    assert.deepEqual(missingStylesheets([link('a.css'), link('b.css', null), link('c.css', null)]), ['b.css', 'c.css']);
    assert.deepEqual(missingStylesheets([link('a.css')]), []);
  });

  test('boots at once when every stylesheet has loaded', async () => {
    const window = fakeWindow({ links: [link('a.css')], readyState: 'interactive' });
    assert.equal(await settled(requireStylesheets(window)), 'resolved');
  });

  test('waits for the document load while a stylesheet is pending', async () => {
    const pending = link('layout.css', null);
    const window = fakeWindow({ links: [link('a.css'), pending], readyState: 'interactive' });
    const ready = requireStylesheets(window);
    assert.equal(await settled(ready), 'pending');
    pending.sheet = LOADED_SHEET;
    window.fire();
    assert.equal(await settled(ready), 'resolved');
  });

  test('fails loudly when a stylesheet never loads', async () => {
    const window = fakeWindow({ links: [link('layout.css', null)], readyState: 'complete' });
    await assert.rejects(requireStylesheets(window), /Stylesheet failed to load: layout\.css/);
  });
});
