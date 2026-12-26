import { findPhase } from '../../domain/chart.js';
import { MOVE_DOWN, MOVE_UP } from '../../domain/chartEdits.js';
import { formatDateRange, formatWorkdays, joinSummary } from '../format.js';
import { withShortcut } from '../shortcuts.js';
import { html } from '../dom.js';
import { actionRow, button, spacer, textInput } from './fields.js';
import { nestingOf, parseRequiredText, taskMovement, taskTiming } from './inspectorModel.js';
import { criticalMark, detailFact, rangeFact } from './phoneFrame.js';
import { arrangeSection } from './taskArrange.js';
import { detailsSection } from './taskDetails.js';
import { linksSection } from './taskLinks.js';
import { indentEdit, outdentEdit, subtasksSection } from './taskNesting.js';
import { datesSection, progressRow, quickRow } from './taskQuick.js';
import { editTask, progressSection, scheduleSection } from './taskSchedule.js';

const CHAIN_HINT = 'next';

const lengthLabel = (task, timing) => {
  if (timing.summary) return formatWorkdays(timing.workdays);
  return task.milestone ? 'Milestone' : formatWorkdays(task.durationDays);
};

const slackLabel = (timing) => (timing.critical ? 'Critical' : `${formatWorkdays(timing.slack)} slack`);

const summaryOf = (task, timing) =>
  joinSummary(formatDateRange(timing.start, timing.finish), lengthLabel(task, timing), slackLabel(timing));

const nameInput = (task, context, chained) =>
  textInput(context, {
    name: 'name',
    value: task.name,
    className: 'inspector-title-input',
    'aria-label': 'Task name',
    tip: chained ? 'Rename the task; Return adds the next one' : 'Rename the task',
    enterKeyHint: chained ? CHAIN_HINT : null,
    onEnter: chained ? () => context.chain(task.id) : null,
    parse: parseRequiredText,
    apply: (name) => editTask(context, 'Rename task', task.id, { name }),
  });

const footerOf = (task, viewModel, context) => {
  const movement = taskMovement(viewModel.chart, task.id);
  const nesting = nestingOf(viewModel.chart, task.id);
  const move = (step) => () => context.actions.moveTask(task.id, step);
  return actionRow(
    button({
      name: 'add-subtask',
      label: 'Add subtask',
      iconName: 'subtask',
      tip: 'Add a task inside this one',
      onClick: () => context.actions.addTask({ parentId: task.id }),
    }),
    button({
      name: 'indent',
      iconName: 'indent',
      tone: 'ghost',
      ariaLabel: 'Indent',
      tip: 'Nest under the task above',
      disabled: !nesting.canIndent,
      onClick: indentEdit(task, context),
    }),
    button({
      name: 'outdent',
      iconName: 'outdent',
      tone: 'ghost',
      ariaLabel: 'Outdent',
      tip: 'Move out of the parent task',
      disabled: !nesting.canOutdent,
      onClick: outdentEdit(task, context),
    }),
    button({
      name: 'move-up',
      iconName: 'up',
      tone: 'ghost',
      ariaLabel: 'Move up',
      tip: withShortcut('Move above the previous task', 'moveUp'),
      disabled: !movement.canMoveUp,
      onClick: move(MOVE_UP),
    }),
    button({
      name: 'move-down',
      iconName: 'down',
      tone: 'ghost',
      ariaLabel: 'Move down',
      tip: withShortcut('Move below the next task', 'moveDown'),
      disabled: !movement.canMoveDown,
      onClick: move(MOVE_DOWN),
    }),
    spacer(),
    button({
      name: 'delete',
      label: 'Delete',
      tone: 'danger',
      tip: 'Delete this task and its subtasks (Delete)',
      onClick: () => context.actions.deleteTask(task.id),
    }),
  );
};

const column = (...sections) => html('div', { className: 'inspector-column' }, sections);

const dockPanel = (task, timing, viewModel, context) => ({
  kicker: 'Task',
  color: findPhase(viewModel.chart, task.phaseId)?.color ?? null,
  title: nameInput(task, context, false),
  titleName: 'name',
  summary: summaryOf(task, timing),
  sections: [
    column(
      scheduleSection(task, timing, viewModel, context),
      timing.summary ? subtasksSection(task, viewModel, context) : null,
    ),
    column(progressSection(task, context), linksSection(task, viewModel, context)),
    column(detailsSection(task, viewModel, context)),
  ],
  actions: footerOf(task, viewModel, context),
});

const phonePanel = (task, timing, viewModel, context) => ({
  color: findPhase(viewModel.chart, task.phaseId)?.color ?? null,
  facts: [
    rangeFact(timing.start, timing.finish),
    detailFact(lengthLabel(task, timing), timing.critical ? criticalMark() : slackLabel(timing)),
  ],
  factsTip: 'Scheduled dates, length and slack',
  title: nameInput(task, context, context.chained(task.id)),
  titleName: 'name',
  peek: [quickRow(task, timing, context), timing.summary ? null : progressRow(task, context)],
  sections: [
    datesSection(task, timing, viewModel, context),
    linksSection(task, viewModel, context),
    timing.summary ? subtasksSection(task, viewModel, context) : null,
    detailsSection(task, viewModel, context),
    arrangeSection(task, viewModel, context),
  ],
  navigation: true,
});

export const taskPanel = (task, viewModel, context) => {
  const timing = taskTiming(task, viewModel.schedule);
  return context.phone
    ? phonePanel(task, timing, viewModel, context)
    : dockPanel(task, timing, viewModel, context);
};
