import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { chartStatusText, libraryGroups } from '../src/view/chartMenu.js';
import { selectionPrompt } from '../src/view/shell/phoneBar.js';
import { historyMessage, TOAST_MS, toastAction, withHistoryFeedback } from '../src/view/shell/phoneToast.js';
import { historyTip, redoLabel, zoomTip } from '../src/view/toolbarMenus.js';

const SAVED_HOUR = 17;
const SAVED_MINUTE = 32;
const SAVED_MONTH = 10;
const SAVED_DAY = 16;
const SAVED_YEAR = 2026;
const THREE = 3;
const FIVE_SECONDS = 5000;
const savedAt = new Date(SAVED_YEAR, SAVED_MONTH, SAVED_DAY, SAVED_HOUR, SAVED_MINUTE);

const historyActions = () => {
  const history = { undoLabel: 'Move task', redoLabel: null };
  const calls = [];
  const actions = {
    undo: () => {
      calls.push('undo');
      Object.assign(history, { undoLabel: null, redoLabel: 'Move task' });
    },
    redo: () => {
      calls.push('redo');
      Object.assign(history, { undoLabel: 'Move task', redoLabel: null });
    },
    edit: () => calls.push('edit'),
  };
  return { history, calls, actions };
};

describe('phone toast', () => {
  test('lasts five seconds', () => {
    assert.equal(TOAST_MS, FIVE_SECONDS);
  });

  test('names the history step in lower case', () => {
    assert.equal(historyMessage('Undid', 'Move task'), 'Undid move task');
  });

  test('gives Undo and Redo their tips and refuses an action without one', () => {
    const run = () => {};
    assert.equal(toastAction({ label: 'Undo', run }).tip, 'Undo this change');
    assert.equal(toastAction({ label: 'Redo', run }).tip, 'Redo this change');
    assert.equal(toastAction({ label: 'Show', run, tip: 'Show the task' }).tip, 'Show the task');
    assert.throws(() => toastAction({ label: 'Show', run }), RangeError);
    assert.throws(() => toastAction({ label: 'Undo' }), TypeError);
  });

  test('undo and redo from any route post the step they changed', () => {
    const { history, calls, actions } = historyActions();
    const posted = [];
    const feedback = { changed: (message, action) => posted.push({ message, action }) };
    const viewActions = withHistoryFeedback({ actions, feedback, history: () => history });
    viewActions.undo();
    assert.equal(posted[0].message, 'Undid move task');
    assert.equal(posted[0].action.label, 'Redo');
    posted[0].action.run();
    assert.equal(posted[1].message, 'Redid move task');
    assert.equal(posted[1].action.label, 'Undo');
    assert.deepEqual(calls, ['undo', 'redo']);
  });

  test('posts nothing when there is nothing to undo or redo', () => {
    const { calls, actions } = historyActions();
    const posted = [];
    const viewActions = withHistoryFeedback({
      actions,
      feedback: { changed: (message) => posted.push(message) },
      history: () => ({ undoLabel: null, redoLabel: null }),
    });
    viewActions.redo();
    assert.deepEqual(posted, []);
    assert.deepEqual(calls, ['redo']);
  });

  test('keeps every other action as it was', () => {
    const { history, actions } = historyActions();
    const viewActions = withHistoryFeedback({ actions, feedback: { changed() {} }, history: () => history });
    assert.equal(viewActions.edit, actions.edit);
    assert.ok(Object.isFrozen(viewActions));
  });
});

describe('chart menu', () => {
  test('the status line says when a draft was saved', () => {
    const document = { status: 'draft', savedAt: savedAt.toISOString() };
    assert.match(chartStatusText(document, savedAt), /^Draft · saved \d/);
    assert.equal(chartStatusText({ status: 'repository', savedAt: null }), 'Matches repository');
  });

  test('groups the library and marks drafts of repository charts only', () => {
    const groups = libraryGroups([
      { key: 'local:one', title: 'One', kind: 'local', hasDraft: true },
      { key: 'repository:two.json', title: 'Two', kind: 'repository', hasDraft: true },
    ]);
    assert.deepEqual(
      groups.map((group) => [group.label, group.entries.map((entry) => [entry.title, entry.draft])]),
      [
        ['Repository', [['Two', true]]],
        ['This browser', [['One', false]]],
      ],
    );
  });

  test('leaves out an empty group', () => {
    const groups = libraryGroups([{ key: 'local:one', title: 'One', kind: 'local', hasDraft: false }]);
    assert.deepEqual(
      groups.map((group) => group.label),
      ['This browser'],
    );
  });
});

describe('select mode bar', () => {
  test('prompts until something is selected, then counts', () => {
    assert.equal(selectionPrompt(0), 'Tap tasks to select');
    assert.equal(selectionPrompt(THREE), '3 selected');
  });
});

describe('toolbar menus', () => {
  test('the More menu names the step Redo would bring back', () => {
    assert.equal(redoLabel('Move task'), 'Redo move task');
    assert.equal(redoLabel(null), 'Redo');
  });

  test('history tips name the step and the shortcut', () => {
    assert.equal(historyTip('Undo', 'Add task', 'undo'), 'Undo add task (⌘Z)');
    assert.equal(historyTip('Redo', null, 'redo'), 'Nothing to redo (⇧⌘Z)');
  });

  test('zoom tips name the level', () => {
    assert.equal(zoomTip({ label: 'Weeks' }), 'Show weeks');
  });
});
