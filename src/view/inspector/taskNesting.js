import { indentTask, outdentTask } from '../../domain/chartEdits.js';
import { actionRow, button, field, linkButton, section } from './fields.js';
import { nestingOf } from './inspectorModel.js';
import { taskList } from './taskList.js';

const containerLink = (nesting, context) =>
  nesting.parent
    ? linkButton({
        name: 'select-parent',
        label: nesting.parent.name,
        tip: 'Select the parent task',
        onClick: () => context.actions.selectTask(nesting.parent.id),
      })
    : linkButton({
        name: 'select-group',
        label: nesting.phase?.name ?? '',
        color: nesting.phase?.color,
        tip: 'Select the group',
        onClick: () => context.actions.selectPhase(nesting.phase.id),
      });

export const insideField = (nesting, context) =>
  field(context, {
    name: 'inside',
    label: 'Inside',
    tip: 'Task or group that holds this task',
    control: containerLink(nesting, context),
  });

export const indentEdit = (task, context) => () =>
  context.edit('Indent task', (chart) => indentTask(chart, task.id));

export const outdentEdit = (task, context) => () =>
  context.edit('Outdent task', (chart) => outdentTask(chart, task.id));

export const subtasksSection = (task, viewModel, context) => {
  const { children } = nestingOf(viewModel.chart, task.id);
  return section(
    'Subtasks',
    taskList({
      tasks: children,
      viewModel,
      context,
      label: 'Subtasks',
      tip: 'Select this subtask',
    }),
    context.phone
      ? null
      : actionRow(
          button({
            name: 'add-subtask-inline',
            label: 'Add subtask',
            iconName: 'subtask',
            tip: 'Add a task inside this one',
            onClick: () => context.actions.addTask({ parentId: task.id }),
          }),
        ),
  );
};
