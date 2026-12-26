import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { findTask } from '../src/domain/chart.js';
import { MOVE_DOWN, MOVE_UP } from '../src/domain/chartEdits.js';
import { scheduleChart } from '../src/domain/schedule.js';
import { checkMenuGroups } from '../src/view/contextMenu.js';
import { statusIconName } from '../src/view/icons.js';
import {
  createChangeReporter,
  linkTargetIds,
  statusToggle,
  taskMenuGroups,
} from '../src/view/taskMenu.js';
import { buildChart, buildTask } from './fixtures.js';

const PROGRESS_PART = 40;
const FULL = 100;

const planChart = () =>
  buildChart([
    buildTask({ id: 'design', name: 'Design' }),
    buildTask({ id: 'build', name: 'Build', dependsOn: ['design'], status: 'done', progressPercent: FULL }),
    buildTask({ id: 'launch', name: 'Launch', phaseId: 'phase-b' }),
    buildTask({ id: 'launch-copy', name: 'Write copy', phaseId: 'phase-b', parentId: 'launch' }),
    buildTask({ id: 'launch-site', name: 'Ship site', phaseId: 'phase-b', parentId: 'launch' }),
  ]);

const viewModelOf = (chart, { selectedIds = [], clipboard = null } = {}) => ({
  chart,
  schedule: scheduleChart(chart),
  selection: null,
  selectedTaskIds: new Set(selectedIds),
  clipboard,
});

const recorder = () => {
  const calls = [];
  const record =
    (name) =>
    (...args) => {
      calls.push([name, ...args]);
      return undefined;
    };
  return {
    calls,
    actions: {
      addTask: record('addTask'),
      edit: record('edit'),
      deleteTask: record('deleteTask'),
      copyTasks: record('copyTasks'),
      cutTasks: record('cutTasks'),
      pasteTasks: record('pasteTasks'),
    },
    touch: { startLink: record('startLink'), startSelect: record('startSelect') },
    report: record('report'),
  };
};

const idsOf = (groups) => groups.map((group) => group.map((entry) => entry.id));

const itemOf = (groups, id) => groups.flat().find((entry) => entry.id === id);

describe('status toggle', () => {
  test('any open status goes to done', () => {
    for (const status of ['not-started', 'in-progress', 'blocked']) {
      assert.equal(statusToggle({ status }).status, 'done', status);
      assert.equal(statusToggle({ status }).label, 'Mark done', status);
    }
  });

  test('done goes back to in progress', () => {
    const toggle = statusToggle({ status: 'done' });
    assert.equal(toggle.status, 'in-progress');
    assert.equal(toggle.label, 'Mark in progress');
  });

  test('uses the glyph of the status it sets', () => {
    assert.equal(statusToggle({ status: 'blocked' }).icon, statusIconName('done'));
    assert.equal(statusToggle({ status: 'done' }).icon, statusIconName('in-progress'));
  });
});

describe('link targets', () => {
  test('excludes the task, its current predecessors, its family and loops', () => {
    const chart = planChart();
    assert.deepEqual([...linkTargetIds(chart, 'build')].sort(), ['launch', 'launch-copy', 'launch-site']);
    assert.deepEqual([...linkTargetIds(chart, 'design')].sort(), ['launch', 'launch-copy', 'launch-site']);
    assert.deepEqual([...linkTargetIds(chart, 'launch-copy')].sort(), ['build', 'design', 'launch-site']);
  });
});

describe('task menu', () => {
  test('lists add, link, copy, cut, status and select, with delete alone and last', () => {
    const chart = planChart();
    const groups = taskMenuGroups(viewModelOf(chart), 'design', recorder());
    assert.deepEqual(idsOf(groups), [
      ['add-below', 'add-subtask', 'wait-for', 'move-down'],
      ['copy', 'cut', 'status', 'select'],
      ['delete'],
    ]);
    assert.equal(itemOf(groups, 'status').label, 'Mark done');
    assert.equal(itemOf(groups, 'delete').tone, 'danger');
    assert.equal(itemOf(groups, 'delete').tip, 'Delete this task');
    assert.equal(checkMenuGroups(groups), groups);
  });

  test('offers mark in progress on a done task', () => {
    const groups = taskMenuGroups(viewModelOf(planChart()), 'build', recorder());
    assert.equal(itemOf(groups, 'status').label, 'Mark in progress');
  });

  test('hides status on a summary task and names its subtasks in the delete tip', () => {
    const groups = taskMenuGroups(viewModelOf(planChart()), 'launch', recorder());
    assert.deepEqual(idsOf(groups), [['add-below', 'add-subtask', 'wait-for', 'move-up'], ['copy', 'cut', 'select'], ['delete']]);
    assert.equal(itemOf(groups, 'delete').tip, 'Delete this task and its subtasks');
  });

  test('hides waits for when no task can be picked', () => {
    const chart = buildChart([buildTask({ id: 'only', name: 'Only' })]);
    const groups = taskMenuGroups(viewModelOf(chart), 'only', recorder());
    assert.equal(itemOf(groups, 'wait-for'), undefined);
  });

  test('gives every item a tip', () => {
    const groups = taskMenuGroups(viewModelOf(planChart()), 'design', recorder());
    for (const entry of groups.flat()) assert.ok(entry.tip.length > 0, entry.id);
  });

  test('rejects an unknown task', () => {
    assert.throws(() => taskMenuGroups(viewModelOf(planChart()), 'missing', recorder()), RangeError);
  });

  test('adds a sibling or a child and asks for the new task to be selected', () => {
    const deps = recorder();
    const groups = taskMenuGroups(viewModelOf(planChart()), 'design', deps);
    itemOf(groups, 'add-below').run();
    itemOf(groups, 'add-subtask').run();
    assert.deepEqual(deps.calls, [
      ['addTask', { afterTaskId: 'design', select: true }],
      ['addTask', { parentId: 'design', select: true }],
    ]);
  });

  test('moves a task up or down through the move action and reports it', async () => {
    const moves = [];
    const messages = [];
    const groups = taskMenuGroups(viewModelOf(planChart()), 'build', {
      ...recorder(),
      actions: { moveTask: (taskId, step) => moves.push([taskId, step]) },
      report: async (change, message) => {
        await change();
        messages.push(message);
      },
    });
    await itemOf(groups, 'move-up').run();
    await itemOf(groups, 'move-down').run();
    assert.deepEqual(moves, [
      ['build', MOVE_UP],
      ['build', MOVE_DOWN],
    ]);
    assert.deepEqual(messages, ['Moved Build up', 'Moved Build down']);
  });

  test('starts link and select modes on the task', () => {
    const deps = recorder();
    const groups = taskMenuGroups(viewModelOf(planChart()), 'design', deps);
    itemOf(groups, 'wait-for').run();
    itemOf(groups, 'select').run();
    assert.deepEqual(deps.calls, [
      ['startLink', 'design'],
      ['startSelect', 'design'],
    ]);
  });

  test('marks the task done through one reported edit', () => {
    const deps = recorder();
    const chart = buildChart([
      buildTask({ id: 'design', name: 'Design', status: 'in-progress', progressPercent: PROGRESS_PART }),
    ]);
    const groups = taskMenuGroups(viewModelOf(chart), 'design', deps);
    itemOf(groups, 'status').run();
    const [[name, change, message]] = deps.calls;
    assert.equal(name, 'report');
    assert.equal(message, 'Marked Design done');
    change();
    const [, label, transform] = deps.calls.at(-1);
    assert.equal(label, 'Mark done');
    const next = findTask(transform(chart), 'design');
    assert.equal(next.status, 'done');
    assert.equal(next.progressPercent, FULL);
  });

  test('reopening keeps the progress', () => {
    const deps = recorder();
    const chart = planChart();
    const groups = taskMenuGroups(viewModelOf(chart), 'build', deps);
    itemOf(groups, 'status').run();
    const [[, change, message]] = deps.calls;
    assert.equal(message, 'Marked Build in progress');
    change();
    const [, label, transform] = deps.calls.at(-1);
    assert.equal(label, 'Mark in progress');
    const next = findTask(transform(chart), 'build');
    assert.equal(next.status, 'in-progress');
    assert.equal(next.progressPercent, FULL);
  });

  test('deletes through the confirmed delete action and reports it', () => {
    const deps = recorder();
    const groups = taskMenuGroups(viewModelOf(planChart()), 'design', deps);
    itemOf(groups, 'delete').run();
    const [[name, change, message]] = deps.calls;
    assert.equal(name, 'report');
    assert.equal(message, 'Deleted Design');
    change();
    assert.deepEqual(deps.calls.at(-1), ['deleteTask', 'design']);
  });
});

describe('task menu clipboard', () => {
  test('copies the task alone when it is not selected', () => {
    const deps = recorder();
    const groups = taskMenuGroups(viewModelOf(planChart(), { selectedIds: ['build'] }), 'design', deps);
    itemOf(groups, 'copy').run();
    assert.deepEqual(deps.calls, [['copyTasks', ['design']]]);
    assert.equal(itemOf(groups, 'copy').tip, 'Copy this task');
  });

  test('copies every selected task when the task is one of them', () => {
    const deps = recorder();
    const viewModel = viewModelOf(planChart(), { selectedIds: ['design', 'build'] });
    const groups = taskMenuGroups(viewModel, 'design', deps);
    itemOf(groups, 'copy').run();
    assert.deepEqual(deps.calls, [['copyTasks', ['design', 'build']]]);
    assert.equal(itemOf(groups, 'copy').tip, 'Copy the selected tasks');
  });

  test('cuts through one reported change', () => {
    const deps = recorder();
    const groups = taskMenuGroups(viewModelOf(planChart()), 'design', deps);
    itemOf(groups, 'cut').run();
    const [[name, change, message]] = deps.calls;
    assert.equal(name, 'report');
    assert.equal(message, 'Cut Design');
    change();
    assert.deepEqual(deps.calls.at(-1), ['cutTasks', ['design']]);
  });

  test('offers paste only with something copied and pastes after the task', () => {
    assert.equal(itemOf(taskMenuGroups(viewModelOf(planChart()), 'design', recorder()), 'paste'), undefined);
    const deps = recorder();
    const clipboard = { tasks: [buildTask({ id: 'copied', name: 'Copied' })] };
    const groups = taskMenuGroups(viewModelOf(planChart(), { clipboard }), 'design', deps);
    itemOf(groups, 'paste').run();
    const [[, change, message]] = deps.calls;
    assert.equal(message, 'Pasted Copied');
    change();
    assert.deepEqual(deps.calls.at(-1), ['pasteTasks', { afterTaskId: 'design' }]);
  });
});

describe('change reporter', () => {
  const setup = () => {
    const state = { viewModel: viewModelOf(planChart()) };
    const messages = [];
    const report = createChangeReporter({
      getViewModel: () => state.viewModel,
      feedback: { changed: (message) => messages.push(message) },
    });
    const changeChart = () => {
      state.viewModel = viewModelOf(buildChart([]));
    };
    return { report, messages, changeChart };
  };

  test('tells the feedback when the chart changed', async () => {
    const { report, messages, changeChart } = setup();
    assert.equal(await report(changeChart, 'Changed'), true);
    assert.deepEqual(messages, ['Changed']);
  });

  test('stays quiet when the edit did not land', async () => {
    const { report, messages } = setup();
    assert.equal(await report(() => {}, 'Changed'), false);
    assert.deepEqual(messages, []);
  });

  test('waits for a confirmed change', async () => {
    const { report, messages, changeChart } = setup();
    const confirmed = report(() => Promise.resolve().then(changeChart), 'Deleted');
    assert.deepEqual(messages, []);
    assert.equal(await confirmed, true);
    assert.deepEqual(messages, ['Deleted']);
  });
});
