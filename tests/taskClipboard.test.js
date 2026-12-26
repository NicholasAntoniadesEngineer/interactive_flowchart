import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { PREFERENCE_DEFAULTS, Session } from '../src/app/session.js';
import { ChartEditError } from '../src/domain/chartEdits.js';
import { parseChart } from '../src/domain/chartSchema.js';
import { copyTasks, pasteTasks, tasksFromText } from '../src/domain/taskClipboard.js';
import { DraftStore } from '../src/persistence/draftStore.js';
import { Preferences } from '../src/persistence/preferences.js';
import { buildChart, buildTask, MemoryStorage, TWO_DAYS } from './fixtures.js';

const HALF_BEND_SHARE = 0.5;
const HALF_BEND = [{ x: HALF_BEND_SHARE, y: 1 }];
const TWO_TASKS = 2;
const THREE_TASKS = 3;
const PIN = '2026-11-25';

const planChart = () =>
  buildChart(
    [
      buildTask({ id: 'design', name: 'Design', owner: 'Ana', notes: 'Sketch first' }),
      buildTask({ id: 'build', name: 'Build', dependsOn: ['design'], startNoEarlierThan: PIN }),
      buildTask({ id: 'launch', name: 'Launch', phaseId: 'phase-b', dependsOn: ['build'] }),
      buildTask({ id: 'copy', name: 'Write copy', phaseId: 'phase-b', parentId: 'launch' }),
      buildTask({ id: 'site', name: 'Ship site', phaseId: 'phase-b', parentId: 'launch', dependsOn: ['copy'] }),
      buildTask({ id: 'party', name: 'Party', phaseId: 'phase-b', durationDays: TWO_DAYS }),
    ],
    { linkBends: { build: { design: HALF_BEND }, site: { copy: HALF_BEND } } },
  );

const sequenceIds = () => {
  let count = 0;
  return (prefix) => {
    count += 1;
    return `${prefix}-new${count}`;
  };
};

const namesIn = (chart) => chart.tasks.map((task) => task.name);

describe('copying tasks', () => {
  test('keeps the subtree, the details and only the links inside the copy', () => {
    const clip = copyTasks(planChart(), ['launch', 'build']);
    assert.deepEqual(
      clip.tasks.map((task) => task.id),
      ['build', 'launch', 'copy', 'site'],
    );
    assert.equal(clip.rootCount, TWO_TASKS);
    const byId = new Map(clip.tasks.map((task) => [task.id, task]));
    assert.deepEqual(byId.get('build').dependsOn, []);
    assert.equal(byId.get('build').startNoEarlierThan, PIN);
    assert.deepEqual(byId.get('launch').dependsOn, ['build']);
    assert.deepEqual(byId.get('site').dependsOn, ['copy']);
    assert.equal(byId.get('copy').parentId, 'launch');
    assert.deepEqual(clip.linkBends, { site: { copy: HALF_BEND } });
    assert.equal(clip.text, 'Build\nLaunch\n\tWrite copy\n\tShip site');
  });

  test('a subtask selected with its parent is copied once', () => {
    const clip = copyTasks(planChart(), ['copy', 'launch']);
    assert.deepEqual(
      clip.tasks.map((task) => task.id),
      ['launch', 'copy', 'site'],
    );
    assert.equal(clip.rootCount, 1);
  });

  test('a subtask copied alone becomes a top-level task in the copy', () => {
    const clip = copyTasks(planChart(), ['site']);
    assert.equal(clip.tasks[0].parentId, null);
    assert.deepEqual(clip.tasks[0].dependsOn, []);
  });

  test('refuses an unknown task and an empty copy', () => {
    assert.throws(() => copyTasks(planChart(), ['missing']), ChartEditError);
    assert.throws(() => copyTasks(planChart(), []), ChartEditError);
  });
});

describe('pasting tasks', () => {
  test('pastes after a task as its siblings with new ids and remapped links', () => {
    const chart = planChart();
    const clip = copyTasks(chart, ['launch']);
    const { chart: next, rootIds } = pasteTasks(chart, clip, { afterTaskId: 'design' }, sequenceIds());
    assert.deepEqual(namesIn(next), ['Design', 'Launch', 'Write copy', 'Ship site', 'Build', 'Launch', 'Write copy', 'Ship site', 'Party']);
    assert.deepEqual(rootIds, ['task-new1']);
    const pasted = next.tasks.slice(1, 1 + clip.tasks.length);
    assert.ok(pasted.every((task) => task.phaseId === 'phase-a'));
    assert.equal(pasted[0].parentId, null);
    assert.equal(pasted[1].parentId, 'task-new1');
    assert.deepEqual(pasted[0].dependsOn, []);
    assert.deepEqual(pasted[2].dependsOn, ['task-new2']);
    assert.deepEqual(next.linkBends['task-new3'], { 'task-new2': HALF_BEND });
    assert.equal(parseChart(next).tasks.length, chart.tasks.length + clip.tasks.length);
  });

  test('pastes after a subtask inside the same parent', () => {
    const chart = planChart();
    const { chart: next, rootIds } = pasteTasks(chart, copyTasks(chart, ['design']), { afterTaskId: 'copy' }, sequenceIds());
    const pasted = next.tasks.find((task) => task.id === rootIds[0]);
    assert.equal(pasted.parentId, 'launch');
    assert.equal(pasted.phaseId, 'phase-b');
    assert.equal(pasted.owner, 'Ana');
    assert.equal(next.tasks.indexOf(pasted), chart.tasks.findIndex((task) => task.id === 'copy') + 1);
    parseChart(next);
  });

  test('pastes at the end of a group', () => {
    const chart = planChart();
    const { chart: next } = pasteTasks(chart, copyTasks(chart, ['party']), { phaseId: 'phase-a' }, sequenceIds());
    assert.deepEqual(namesIn(next).slice(0, THREE_TASKS), ['Design', 'Build', 'Party']);
  });

  test('pastes into another chart', () => {
    const clip = copyTasks(planChart(), ['build', 'launch']);
    const other = buildChart([], { id: 'chart-other' });
    const { chart: next, rootIds } = pasteTasks(other, clip, { phaseId: 'phase-b' }, sequenceIds());
    assert.equal(rootIds.length, TWO_TASKS);
    assert.equal(parseChart(next).tasks.length, clip.tasks.length);
  });

  test('refuses an unknown place', () => {
    const chart = planChart();
    const clip = copyTasks(chart, ['design']);
    assert.throws(() => pasteTasks(chart, clip, { afterTaskId: 'missing' }, sequenceIds()), ChartEditError);
    assert.throws(() => pasteTasks(chart, clip, { phaseId: 'missing' }, sequenceIds()), ChartEditError);
  });
});

describe('tasks from text', () => {
  test('makes a task per line and nests by indent', () => {
    const clip = tasksFromText('Plan\n\tBook flights\n  Pack\n\n Call bank\tLater\r\nDone');
    assert.deepEqual(
      clip.tasks.map((task) => task.name),
      ['Plan', 'Book flights', 'Pack', 'Call bank', 'Done'],
    );
    const [plan, flights, pack, bank, done] = clip.tasks;
    assert.equal(plan.parentId, null);
    assert.equal(flights.parentId, plan.id);
    assert.equal(pack.parentId, plan.id);
    assert.equal(bank.parentId, null);
    assert.equal(done.parentId, null);
    assert.equal(clip.rootCount, THREE_TASKS);
  });

  test('a deeper indent than the line above nests one level only', () => {
    const [first, second] = tasksFromText('One\n\t\t\tTwo').tasks;
    assert.equal(second.parentId, first.id);
  });

  test('gives nothing for blank text', () => {
    assert.equal(tasksFromText(' \n\t\n'), null);
  });

  test('pasted text makes a valid chart', () => {
    const chart = planChart();
    const { chart: next } = pasteTasks(chart, tasksFromText('A\n\tB'), { afterTaskId: 'party' }, sequenceIds());
    assert.deepEqual(namesIn(parseChart(next)).slice(-TWO_TASKS), ['A', 'B']);
  });
});

const openSession = () => {
  const storage = new MemoryStorage();
  const written = [];
  const session = new Session({
    locale: 'en-GB',
    saveFile: async () => {},
    writeClipboard: async (text) => {
      written.push(text);
    },
    projectStore: null,
    drafts: new DraftStore(storage),
    preferences: new Preferences(storage, PREFERENCE_DEFAULTS),
    confirmChoice: async () => null,
    baseUrl: 'http://localhost/',
    keepStorage: async () => true,
    isStandalone: () => false,
  });
  session.actions.createChart();
  session.actions.edit('Seed', () => planChart());
  return { session, written };
};

describe('session clipboard', () => {
  test('copy keeps the tasks and writes their names to the system clipboard', () => {
    const { session, written } = openSession();
    session.actions.selectTasks(['launch']);
    const clip = session.actions.copySelection();
    assert.equal(session.store.state.clipboard, clip);
    assert.deepEqual(written, ['Launch\n\tWrite copy\n\tShip site']);
  });

  test('paste lands after the selected task, selects the copies and is one undo step', () => {
    const { session } = openSession();
    session.actions.selectTasks(['party']);
    session.actions.copySelection();
    session.actions.selectTasks(['design']);
    assert.equal(session.actions.pasteTasks(), true);
    const { chart, selection, history } = session.store.state;
    assert.deepEqual(namesIn(chart).slice(0, TWO_TASKS), ['Design', 'Party']);
    assert.deepEqual(selection.ids, [chart.tasks[1].id]);
    assert.equal(history.undoLabel, 'Paste 1 task');
    session.actions.undo();
    assert.deepEqual(namesIn(session.store.state.chart), namesIn(planChart()));
  });

  test('cut removes the tasks in one step and paste brings them back', () => {
    const { session } = openSession();
    session.actions.selectTasks(['launch']);
    session.actions.cutSelection();
    assert.deepEqual(namesIn(session.store.state.chart), ['Design', 'Build', 'Party']);
    assert.equal(session.store.state.history.undoLabel, 'Cut 3 tasks');
    session.actions.selectTasks(['build']);
    session.actions.pasteTasks();
    assert.deepEqual(namesIn(session.store.state.chart), ['Design', 'Build', 'Launch', 'Write copy', 'Ship site', 'Party']);
  });

  test('pasting the copied text uses the full copy', () => {
    const { session } = openSession();
    session.actions.selectTasks(['design']);
    const clip = session.actions.copySelection();
    session.actions.pasteText(clip.text);
    const pasted = session.store.state.chart.tasks[1];
    assert.equal(pasted.notes, 'Sketch first');
  });

  test('pasting other text makes a task per line, and blank text does nothing', () => {
    const { session } = openSession();
    session.actions.selectPhase('phase-a');
    assert.equal(session.actions.pasteText('Get visa\nOpen account'), true);
    assert.deepEqual(namesIn(session.store.state.chart).slice(TWO_TASKS, TWO_TASKS + TWO_TASKS), ['Get visa', 'Open account']);
    const before = session.store.state.chart;
    assert.equal(session.actions.pasteText('  '), false);
    assert.equal(session.store.state.chart, before);
  });

  test('paste with nothing copied does nothing', () => {
    const { session } = openSession();
    assert.equal(session.actions.pasteTasks(), false);
  });

  test('a refused system clipboard keeps the copy and says so', async () => {
    const storage = new MemoryStorage();
    const session = new Session({
      locale: 'en-GB',
      saveFile: async () => {},
      writeClipboard: async () => {
        throw new Error('Not allowed.');
      },
      projectStore: null,
      drafts: new DraftStore(storage),
      preferences: new Preferences(storage, PREFERENCE_DEFAULTS),
      confirmChoice: async () => null,
      baseUrl: 'http://localhost/',
      keepStorage: async () => true,
      isStandalone: () => false,
    });
    session.actions.createChart();
    session.actions.edit('Seed', () => planChart());
    session.actions.selectTasks(['design']);
    session.actions.copySelection();
    await new Promise((resolve) => setTimeout(resolve));
    assert.ok(session.store.state.clipboard);
    assert.ok(session.store.state.notices.some((notice) => notice.title === 'Copied in the planner only'));
  });
});
