import { clearPins, shiftTasks, updateTasks } from '../../domain/bulkEdits.js';
import { findPhase, MAX_DURATION } from '../../domain/chart.js';
import { html } from '../dom.js';
import { formatCount, formatDateRange, formatWorkdays, joinSummary } from '../format.js';
import {
  actionRow,
  button,
  controlId,
  field,
  fieldGrid,
  inline,
  section,
  spacer,
  textInput,
} from './fields.js';
import { formatDayUnit, formatTaskCount } from './inspectorFormat.js';
import {
  findPhaseByName,
  moveTasksToGroup,
  outermostIds,
  parseOptionalText,
  parseRequiredText,
  parseWholeNumber,
  selectionSummary,
  sharedValue,
} from './inspectorModel.js';
import { detailFact, peekRow, rangeFact } from './phoneFrame.js';
import { statusControl } from './statusControl.js';
import { GROUP_LIST_ID, groupOptions, OWNER_LIST_ID, ownerOptions } from './taskDetails.js';
import { taskList } from './taskList.js';

const SHIFT_NAME = 'shift-days';
const SHIFT_DEFAULT = 1;
const MIXED_PLACEHOLDER = 'Mixed';
const SHIFT_TIP = 'Move every selected task by a number of days; this pins their starts';
const SHIFT_UNIT_TIP = 'Calendar days';

const DOCK_SHIFT = Object.freeze({ inputClass: 'input input-number', unitOf: () => 'days' });
const PHONE_SHIFT = Object.freeze({
  inputClass: 'input input-number inspector-stepper-input',
  unitOf: (value) => formatDayUnit(Number(value)),
});

const shiftControl = (ids, count, context, layout) => {
  const unit = html('span', { className: 'input-affix-text', 'data-tip': SHIFT_UNIT_TIP });
  const input = html('input', {
    type: 'number',
    name: SHIFT_NAME,
    id: controlId(SHIFT_NAME),
    className: layout.inputClass,
    min: 1,
    max: MAX_DURATION,
    step: 1,
    inputMode: 'numeric',
    autocomplete: 'off',
    'data-tip': 'Number of days to shift',
    onInput: (event) => {
      context.keep(SHIFT_NAME, event.currentTarget.value);
      unit.textContent = layout.unitOf(event.currentTarget.value);
    },
  });
  input.value = context.kept(SHIFT_NAME) ?? String(SHIFT_DEFAULT);
  input.defaultValue = input.value;
  unit.textContent = layout.unitOf(input.value);
  const shift = (direction) => () => {
    const result = parseWholeNumber(input.value, 1, MAX_DURATION);
    if ('error' in result) {
      context.fail(SHIFT_NAME, result.error);
      return;
    }
    context.pass(SHIFT_NAME);
    const days = result.value * direction;
    context.edit(`Shift ${formatTaskCount(count)}`, (chart) => shiftTasks(chart, ids, days));
  };
  return {
    target: input,
    control: inline(
      html('div', { className: 'input-affix' }, input, unit),
      button({ name: 'shift-earlier', label: 'Earlier', tip: 'Move the tasks earlier', onClick: shift(-1) }),
      button({ name: 'shift-later', label: 'Later', tip: 'Move the tasks later', onClick: shift(1) }),
    ),
  };
};

const shiftField = (ids, count, context) => {
  const shift = shiftControl(ids, count, context, DOCK_SHIFT);
  return field(context, { name: SHIFT_NAME, label: 'Shift', tip: SHIFT_TIP, ...shift });
};

const sharedStatus = (tasks, ids, context) => {
  const status = sharedValue(tasks, (task) => task.status);
  return statusControl({
    status: status.mixed ? null : status.value,
    tip: 'Set the status of every selected task',
    onChange: (value) =>
      context.edit('Change status', (chart) => updateTasks(chart, ids, { status: value })),
  });
};

const pinsField = (ids, summary, context) =>
  field(context, {
    name: 'pins',
    label: 'Pins',
    tip: 'Tasks with a fixed earliest start',
    group: true,
    control: inline(
      html('span', { className: 'inspector-value' }, formatCount(summary.pinnedCount, 'pinned', 'pinned')),
      button({
        name: 'clear-pins',
        label: 'Clear pins',
        disabled: summary.pinnedCount === 0,
        tip: 'Remove every pin; links decide the starts',
        onClick: () => context.edit('Clear pins', (chart) => clearPins(chart, ids)),
      }),
    ),
  });

const scheduleSection = (tasks, ids, summary, context) => {
  const statusPicker = sharedStatus(tasks, ids, context);
  return section(
    'Schedule',
    fieldGrid(
      shiftField(ids, tasks.length, context),
      pinsField(ids, summary, context),
      field(context, {
        name: 'status',
        label: 'Status',
        tip: 'Status of the selected tasks',
        control: statusPicker.control,
        target: statusPicker.target,
      }),
    ),
  );
};

const detailsSection = (tasks, ids, viewModel, context) => {
  const { chart } = viewModel;
  const phase = sharedValue(tasks, (task) => task.phaseId);
  const owner = sharedValue(tasks, (task) => task.owner);
  const movable = outermostIds(chart, ids);
  return section(
    'Details',
    fieldGrid(
      field(context, {
        name: 'group',
        label: 'Group',
        tip: 'Group that holds the tasks',
        control: textInput(context, {
          name: 'group',
          value: phase.mixed ? '' : (findPhase(chart, phase.value)?.name ?? ''),
          placeholder: phase.mixed ? MIXED_PLACEHOLDER : null,
          list: GROUP_LIST_ID,
          tip: 'Type a group name to move every selected task; a new name creates the group',
          parse: parseRequiredText,
          equals: (name) => !phase.mixed && findPhaseByName(chart, name)?.id === phase.value,
          apply: (name) =>
            context.edit(`Move ${formatTaskCount(tasks.length)} to group`, moveTasksToGroup(movable, name)),
        }),
      }),
      field(context, {
        name: 'owner',
        label: 'Owner',
        tip: 'Person responsible for the tasks',
        control: textInput(context, {
          name: 'owner',
          value: owner.mixed ? '' : owner.value,
          placeholder: owner.mixed ? MIXED_PLACEHOLDER : null,
          list: OWNER_LIST_ID,
          tip: 'Type an owner to set it on every selected task',
          parse: parseOptionalText,
          equals: (value) => !owner.mixed && value === owner.value,
          apply: (value) =>
            context.edit('Change owner', (current) => updateTasks(current, ids, { owner: value })),
        }),
      }),
    ),
    groupOptions(chart),
    ownerOptions(chart),
  );
};

const tasksSection = (tasks, viewModel, context) =>
  section('Tasks', taskList({ tasks, viewModel, context, label: 'Selected tasks', tip: 'Select only this task' }));

const deleteRow = (ids, countLabel, context) =>
  actionRow(
    spacer(),
    button({
      name: 'delete',
      label: `Delete ${countLabel}`,
      tone: 'danger',
      tip: 'Delete the selected tasks and their subtasks (Delete)',
      onClick: () => context.actions.deleteTasks(ids),
    }),
  );

const dockPanel = (tasks, ids, summary, viewModel, context) => {
  const countLabel = formatTaskCount(tasks.length);
  return {
    kicker: 'Selection',
    color: null,
    title: html('h2', { className: 'inspector-title' }, countLabel),
    titleName: null,
    summary: joinSummary(formatDateRange(summary.start, summary.finish), formatWorkdays(summary.workdays)),
    sections: [
      scheduleSection(tasks, ids, summary, context),
      detailsSection(tasks, ids, viewModel, context),
      tasksSection(tasks, viewModel, context),
    ],
    actions: deleteRow(ids, countLabel, context),
  };
};

const phonePanel = (tasks, ids, summary, viewModel, context) => {
  const countLabel = formatTaskCount(tasks.length);
  return {
    color: null,
    facts: [rangeFact(summary.start, summary.finish), detailFact(formatWorkdays(summary.workdays))],
    factsTip: 'Overall span of the selected tasks',
    title: html('h2', { className: 'inspector-title' }, countLabel),
    titleName: null,
    peek: [
      peekRow({ className: 'inspector-peek-extra' }, sharedStatus(tasks, ids, context).control),
      peekRow(
        {
          className: 'inspector-peek-extra',
          label: 'Shift',
          labelFor: SHIFT_NAME,
          tip: SHIFT_TIP,
          error: context.errorFor(SHIFT_NAME),
        },
        shiftControl(ids, tasks.length, context, PHONE_SHIFT).control,
      ),
    ],
    sections: [
      section('Dates', fieldGrid(pinsField(ids, summary, context))),
      detailsSection(tasks, ids, viewModel, context),
      tasksSection(tasks, viewModel, context),
      section(null, deleteRow(ids, countLabel, context)),
    ],
    navigation: false,
  };
};

export const selectionPanel = (tasks, viewModel, context) => {
  const ids = tasks.map((task) => task.id);
  const summary = selectionSummary(tasks, viewModel.schedule);
  return context.phone
    ? phonePanel(tasks, ids, summary, viewModel, context)
    : dockPanel(tasks, ids, summary, viewModel, context);
};
