import { findTask } from '../domain/chart.js';
import { MOVE_DOWN, MOVE_UP, moveTarget, updateTask } from '../domain/chartEdits.js';
import { canDependOn } from '../domain/dependencyGraph.js';
import { statusIconName } from './icons.js';

const DONE = 'done';
const IN_PROGRESS = 'in-progress';

const TOGGLES = Object.freeze({
  finish: Object.freeze({
    status: DONE,
    label: 'Mark done',
    outcome: 'done',
    icon: statusIconName(DONE),
    tip: 'Set the status to done',
  }),
  reopen: Object.freeze({
    status: IN_PROGRESS,
    label: 'Mark in progress',
    outcome: 'in progress',
    icon: statusIconName(IN_PROGRESS),
    tip: 'Set the status back to in progress',
  }),
});

const MOVES = Object.freeze([
  Object.freeze({
    step: MOVE_UP,
    id: 'move-up',
    label: 'Move up',
    icon: 'moveUp',
    tip: 'Move above the previous task',
    outcome: 'up',
  }),
  Object.freeze({
    step: MOVE_DOWN,
    id: 'move-down',
    label: 'Move down',
    icon: 'moveDown',
    tip: 'Move below the next task',
    outcome: 'down',
  }),
]);

const moveItems = (viewModel, task, { actions, report }) =>
  MOVES.filter((move) => moveTarget(viewModel.chart, task.id, move.step) !== null).map((move) => ({
    id: move.id,
    label: move.label,
    icon: move.icon,
    tip: move.tip,
    run: () => report(() => actions.moveTask(task.id, move.step), `Moved ${task.name} ${move.outcome}`),
  }));

export const statusToggle = (task) => (task.status === DONE ? TOGGLES.reopen : TOGGLES.finish);

export const linkTargetIds = (chart, taskId) =>
  new Set(
    chart.tasks
      .filter((candidate) => canDependOn(chart.tasks, taskId, candidate.id))
      .map((candidate) => candidate.id),
  );

const hasLinkTarget = (chart, taskId) =>
  chart.tasks.some((candidate) => canDependOn(chart.tasks, taskId, candidate.id));

export const createChangeReporter =
  ({ getViewModel, feedback }) =>
  async (change, message) => {
    const before = getViewModel().chart;
    await change();
    if (getViewModel().chart === before) return false;
    feedback.changed(message);
    return true;
  };

const describeClip = (clipboard) =>
  clipboard.tasks.length === 1 ? clipboard.tasks[0].name : `${clipboard.tasks.length} tasks`;

const requireTask = (viewModel, taskId) => {
  const task = findTask(viewModel.chart, taskId);
  if (!task) throw new RangeError(`Unknown task "${taskId}"`);
  return task;
};

export const taskMenuGroups = (viewModel, taskId, { actions, touch, report }) => {
  const task = requireTask(viewModel, taskId);
  const { summary } = viewModel.schedule.tasks.get(taskId);
  const toggle = statusToggle(task);
  const structure = [
    {
      id: 'add-below',
      label: 'Add task below',
      icon: 'rowBelow',
      tip: 'Add a task after this one',
      run: () => actions.addTask({ afterTaskId: taskId, select: true }),
    },
    {
      id: 'add-subtask',
      label: 'Add subtask',
      icon: 'subtask',
      tip: 'Add a task inside this one',
      run: () => actions.addTask({ parentId: taskId, select: true }),
    },
    hasLinkTarget(viewModel.chart, taskId) && {
      id: 'wait-for',
      label: 'Waits for…',
      icon: 'link',
      tip: 'Pick the task that must finish first',
      run: () => touch.startLink(taskId),
    },
    ...moveItems(viewModel, task, { actions, report }),
  ];
  const state = [
    !summary && {
      id: 'status',
      label: toggle.label,
      icon: toggle.icon,
      tip: toggle.tip,
      run: () =>
        report(
          () => actions.edit(toggle.label, (chart) => updateTask(chart, taskId, { status: toggle.status })),
          `Marked ${task.name} ${toggle.outcome}`,
        ),
    },
    {
      id: 'select',
      label: 'Select',
      icon: 'selectTasks',
      tip: 'Select several tasks',
      run: () => touch.startSelect(taskId),
    },
  ];
  const copyIds = viewModel.selectedTaskIds.has(taskId) ? [...viewModel.selectedTaskIds] : [taskId];
  const copyCount = copyIds.length === 1 ? task.name : `${copyIds.length} tasks`;
  const clipboard = [
    {
      id: 'copy',
      label: 'Copy',
      icon: 'duplicate',
      tip: copyIds.length === 1 ? 'Copy this task' : 'Copy the selected tasks',
      run: () => actions.copyTasks(copyIds),
    },
    {
      id: 'cut',
      label: 'Cut',
      icon: 'cut',
      tip: copyIds.length === 1 ? 'Copy this task, then remove it' : 'Copy the selected tasks, then remove them',
      run: () => report(() => actions.cutTasks(copyIds), `Cut ${copyCount}`),
    },
    viewModel.clipboard && {
      id: 'paste',
      label: 'Paste',
      icon: 'paste',
      tip: 'Paste the copied tasks after this one',
      run: () => report(() => actions.pasteTasks({ afterTaskId: taskId }), `Pasted ${describeClip(viewModel.clipboard)}`),
    },
  ];
  const removal = [
    {
      id: 'delete',
      label: 'Delete',
      icon: 'trash',
      tone: 'danger',
      tip: summary ? 'Delete this task and its subtasks' : 'Delete this task',
      run: () => report(() => actions.deleteTask(taskId), `Deleted ${task.name}`),
    },
  ];
  return [structure, [...clipboard, ...state], removal]
    .map((group) => group.filter(Boolean))
    .filter((group) => group.length > 0);
};
