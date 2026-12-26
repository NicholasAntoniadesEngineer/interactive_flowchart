import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, test } from 'node:test';

const DIALOG_URL = new URL('../styles/dialog.css', import.meta.url);
const SETTINGS_URL = new URL('../styles/settings.css', import.meta.url);
const PRINT_URL = new URL('../styles/print.css', import.meta.url);

const ruleBody = (css, selector) => {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `missing ${selector}`);
  return css.slice(start, css.indexOf('}', start));
};

describe('dialog style', () => {
  test('keeps every dialog inside the safe area on all four sides', async () => {
    const css = await readFile(DIALOG_URL, 'utf8');
    const dialog = ruleBody(css, '.dialog');
    assert.match(dialog, /inset-block:\s*var\(--dialog-safe-top\)\s+var\(--dialog-safe-bottom\);/);
    assert.match(dialog, /inset-inline:\s*var\(--dialog-safe-left\)\s+var\(--dialog-safe-right\);/);
    assert.match(css, /--dialog-short-block:[^;]*--dialog-safe-top[^;]*--dialog-safe-bottom/);
  });

  test('sizes the print dialog from the safe room, not the raw viewport', async () => {
    const css = await readFile(PRINT_URL, 'utf8');
    assert.match(ruleBody(css, '.print-dialog'), /block-size:\s*min\(var\(--print-dialog-block\),\s*var\(--dialog-room-block\)\);/);
  });

  test('hides the task editor panel setting where the layout fixes the editor position', async () => {
    const css = await readFile(SETTINGS_URL, 'utf8');
    assert.match(
      css,
      /@container app \(width < 72em\)\s*\{\s*\.settings-grid > \.settings-panel-field\s*\{\s*display:\s*none;/,
    );
  });
});
