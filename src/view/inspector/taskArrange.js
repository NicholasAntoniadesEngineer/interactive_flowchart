import { MOVE_DOWN, MOVE_UP } from '../../domain/chartEdits.js';
import { html } from '../dom.js';
import { withShortcut } from '../shortcuts.js';
import { actionRow, button, fieldGrid, section, spacer } from './fields.js';
import { nestingOf, taskMovement } from './inspectorModel.js';
import { indentEdit, insideField, outdentEdit } from './taskNesting.js';

export const arrangeSection = (task, viewModel, context) => {
  const nesting = nestingOf(viewModel.chart, task.id);
  const movement = taskMovement(viewModel.chart, task.id);
  const move = (step) => () => context.actions.moveTask(task.id, step);
  return section(
    'Arrange',
    fieldGrid(insideField(nesting, context)),
    html(
      'div',
      { className: 'inspector-arrange' },
      button({
        name: 'indent',
        iconName: 'indent',
        ariaLabel: 'Indent',
        tip: 'Nest under the task above',
        disabled: !nesting.canIndent,
        onClick: indentEdit(task, context),
      }),
      button({
        name: 'outdent',
        iconName: 'outdent',
        ariaLabel: 'Outdent',
        tip: 'Move out of the parent task',
        disabled: !nesting.canOutdent,
        onClick: outdentEdit(task, context),
      }),
      button({
        name: 'move-up',
        iconName: 'moveUp',
        ariaLabel: 'Move up',
        tip: withShortcut('Move above the previous task', 'moveUp'),
        disabled: !movement.canMoveUp,
        onClick: move(MOVE_UP),
      }),
      button({
        name: 'move-down',
        iconName: 'moveDown',
        ariaLabel: 'Move down',
        tip: withShortcut('Move below the next task', 'moveDown'),
        disabled: !movement.canMoveDown,
        onClick: move(MOVE_DOWN),
      }),
    ),
    actionRow(
      button({
        name: 'add-subtask',
        label: 'Add subtask',
        iconName: 'subtask',
        tip: 'Add a task inside this one',
        onClick: () => context.actions.addTask({ parentId: task.id, select: true }),
      }),
      spacer(),
      button({
        name: 'delete',
        label: 'Delete',
        tone: 'danger',
        tip: 'Delete this task and its subtasks (Delete)',
        onClick: () => context.actions.deleteTask(task.id),
      }),
    ),
  );
};
