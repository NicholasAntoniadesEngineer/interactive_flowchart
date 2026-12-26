import { dayFromIso, isoFromDay } from '../../domain/calendar.js';
import {
  DEFAULT_DURATION,
  MAX_DURATION,
  MILESTONE_DURATION,
  PROGRESS_MAX,
  PROGRESS_MIN,
} from '../../domain/chart.js';
import { updateTask } from '../../domain/chartEdits.js';
import { formatFullDate, formatWorkdays } from '../format.js';
import {
  affixed,
  checkbox,
  chip,
  field,
  fieldGrid,
  inline,
  rangeInput,
  section,
  textInput,
  valueText,
} from './fields.js';
import { formatPercent } from './inspectorFormat.js';
import { parsePinDate, parseWholeNumber, startSource } from './inspectorModel.js';
import { statusControl } from './statusControl.js';

const PROGRESS_STEP = 5;

const START_HINTS = Object.freeze({
  pinned: null,
  'pinned-links': 'Links set a later start',
  'pinned-parent': 'Parent pin sets a later start',
  'pinned-project': 'Project starts later',
  parent: 'Parent pin',
  links: 'From links',
  project: 'Project start',
});
const SUMMARY_HINT = 'From subtasks';

export const editTask = (context, label, taskId, patch) =>
  context.edit(label, (chart) => updateTask(chart, taskId, patch));

const pinChip = (task, context) =>
  chip({
    tag: 'span',
    name: 'clear-start-pin',
    label: 'Pinned',
    tip: `Start no earlier than ${formatFullDate(dayFromIso(task.startNoEarlierThan))}`,
    removeLabel: 'Remove pin',
    removeTip: 'Remove the pin; links decide the start',
    onRemove: () => editTask(context, 'Remove pin', task.id, { startNoEarlierThan: null }),
  });

export const startField = (task, timing, viewModel, context) => {
  const pinned = Boolean(task.startNoEarlierThan);
  const input = textInput(context, {
    name: 'start',
    type: 'date',
    value: isoFromDay(timing.start),
    tip: 'Pick a date to pin the start',
    parse: parsePinDate(pinned),
    apply: (value) =>
      editTask(context, value ? 'Pin start' : 'Remove pin', task.id, { startNoEarlierThan: value }),
  });
  return field(context, {
    name: 'start',
    label: 'Start',
    tip: 'First workday of the task',
    target: input,
    control: inline(input, pinned ? pinChip(task, context) : null),
    hint: START_HINTS[startSource(viewModel.chart, viewModel.schedule, task.id)],
  });
};

export const summaryDatesFields = (task, timing, context) => [
  field(context, {
    name: 'start',
    label: 'Start',
    tip: 'First workday of the earliest subtask',
    control: inline(
      valueText(formatFullDate(timing.start), 'Set by the subtasks'),
      task.startNoEarlierThan ? pinChip(task, context) : null,
    ),
    hint: SUMMARY_HINT,
  }),
  field(context, {
    name: 'finish',
    label: 'Finish',
    tip: 'Last workday of the latest subtask',
    control: valueText(formatFullDate(timing.finish), 'Set by the subtasks'),
  }),
  field(context, {
    name: 'duration',
    label: 'Duration',
    tip: 'Workdays from the first subtask start to the last subtask finish',
    control: valueText(formatWorkdays(timing.workdays), 'Set by the subtasks'),
  }),
];

export const durationInput = (task, context, className) =>
  textInput(context, {
    name: 'duration',
    type: 'number',
    value: task.durationDays,
    min: MILESTONE_DURATION,
    max: MAX_DURATION,
    step: 1,
    inputMode: 'numeric',
    className,
    tip: 'Length in workdays',
    parse: (raw) => parseWholeNumber(raw, MILESTONE_DURATION, MAX_DURATION),
    apply: (value) => editTask(context, 'Change duration', task.id, { durationDays: value }),
  });

export const milestoneCheckbox = (task, context) =>
  checkbox({
    name: 'milestone',
    label: 'Milestone',
    checked: task.milestone,
    tip: 'Show as a zero-length marker',
    onChange: (checked) =>
      editTask(
        context,
        checked ? 'Set milestone' : 'Clear milestone',
        task.id,
        checked ? { milestone: true } : { milestone: false, durationDays: DEFAULT_DURATION },
      ),
  });

const durationField = (task, viewModel, context) => {
  const duration = durationInput(task, context, 'input-number');
  return field(context, {
    name: 'duration',
    label: 'Duration',
    tip: 'How long the task takes',
    target: duration,
    control: inline(
      affixed(duration, viewModel.chart.skipWeekends ? 'workdays' : 'days', 'Length unit'),
      milestoneCheckbox(task, context),
    ),
  });
};

export const finishField = (timing, context) =>
  field(context, {
    name: 'finish',
    label: 'Finish',
    tip: 'Last workday of the task',
    control: valueText(formatFullDate(timing.finish), 'Start plus duration'),
  });

const leafDateFields = (task, timing, viewModel, context) => [
  startField(task, timing, viewModel, context),
  finishField(timing, context),
  durationField(task, viewModel, context),
];

export const progressControl = (task, context) =>
  rangeInput({
    name: 'progress',
    value: task.progressPercent,
    min: PROGRESS_MIN,
    max: PROGRESS_MAX,
    step: PROGRESS_STEP,
    format: formatPercent,
    tip: 'Drag to set how much is done',
    valueTip: 'Share done',
    onCommit: (value) => editTask(context, 'Change progress', task.id, { progressPercent: value }),
  });

export const taskStatusControl = (task, context) =>
  statusControl({
    status: task.status,
    tip: 'Choose the task status',
    onChange: (value) => editTask(context, 'Change status', task.id, { status: value }),
  });

export const progressSection = (task, context) => {
  const progress = progressControl(task, context);
  const status = taskStatusControl(task, context);
  return section(
    'Progress',
    fieldGrid(
      field(context, {
        name: 'status',
        label: 'Status',
        tip: 'Where the task stands',
        control: status.control,
        target: status.target,
      }),
      field(context, {
        name: 'progress',
        label: 'Done',
        tip: 'Share of the work done',
        control: progress.control,
        target: progress.target,
      }),
    ),
  );
};

export const scheduleSection = (task, timing, viewModel, context) =>
  section(
    'Schedule',
    fieldGrid(
      ...(timing.summary
        ? summaryDatesFields(task, timing, context)
        : leafDateFields(task, timing, viewModel, context)),
    ),
  );
