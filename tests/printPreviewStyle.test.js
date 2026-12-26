import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, test } from 'node:test';

const STYLE_URL = new URL('../styles/print.css', import.meta.url);

describe('print preview style', () => {
  test('scales sheets with a transform, never CSS zoom, so registered lengths keep their size in WebKit', async () => {
    const css = await readFile(STYLE_URL, 'utf8');
    assert.doesNotMatch(css, /(^|[\s;{])zoom\s*:/m);
    assert.match(css, /transform:\s*scale\(var\(--print-preview-scale\)\)/);
  });

  test('clips each sheet instead of hiding overflow, so no script or focus can scroll a page out of its frame', async () => {
    const css = await readFile(STYLE_URL, 'utf8');
    const sheet = css.match(/\.print-preview-sheet\s*\{[^}]*\}/);
    assert.ok(sheet);
    assert.match(sheet[0], /overflow:\s*clip;/);
  });
});
