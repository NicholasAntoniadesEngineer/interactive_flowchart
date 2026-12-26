import { findTask } from '../../domain/chart.js';
import { updateTask } from '../../domain/chartEdits.js';
import { html } from '../dom.js';
import { affixed, button, controlId, fieldGrid, section } from './fields.js';
import { formatDayUnit } from './inspectorFormat.js';
import { durationSteps, steppedDuration } from './inspectorModel.js';
import { peekRow } from './phoneFrame.js';
import {
  durationInput,
  finishField,
  milestoneCheckbox,
  progressControl,
  startField,
  summaryDatesFields,
  taskStatusControl,
} from './taskSchedule.js';

const DURATION_NAME = 'duration';
const STEPPER_INPUT_CLASS = 'input-number inspector-stepper-input';
const ERROR_ID = `${controlId(DURATION_NAME)}-error`;

const stepDuration = (task, context, step) => () =>
  context.edit('Change duration', (chart) =>
    updateTask(chart, task.id, {
      durationDays: steppedDuration(findTask(chart, task.id).durationDays, step),
    }),
  );

const durationStepper = (task, context, error) => {
  const steps = durationSteps(task.durationDays);
  const input = durationInput(task, context, STEPPER_INPUT_CLASS);
  input.setAttribute('aria-label', 'Duration in workdays');
  if (error) {
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', ERROR_ID);
  }
  return html(
    'div',
    { className: 'inspector-stepper', role: 'group', 'aria-label': 'Duration' },
    button({
      name: 'duration-less',
      iconName: 'minus',
      tone: 'ghost',
      ariaLabel: 'Shorter',
      tip: 'One workday shorter',
      disabled: !steps.canShorten,
      onClick: stepDuration(task, context, -1),
    }),
    affixed(input, formatDayUnit(task.durationDays), 'Length in workdays'),
    button({
      name: 'duration-more',
      iconName: 'plus',
      tone: 'ghost',
      ariaLabel: 'Longer',
      tip: 'One workday longer',
      disabled: !steps.canLengthen,
      onClick: stepDuration(task, context, 1),
    }),
  );
};

export const quickRow = (task, timing, context) => {
  const status = taskStatusControl(task, context);
  const error = context.errorFor(DURATION_NAME);
  const stepped = !timing.summary && !task.milestone;
  return peekRow(
    {
      className: 'inspector-peek-extra inspector-peek-quick',
      error: stepped ? error : null,
      errorId: ERROR_ID,
    },
    status.control,
    stepped ? durationStepper(task, context, error) : null,
  );
};

export const progressRow = (task, context) =>
  peekRow(
    {
      className: 'inspector-peek-extra',
      label: 'Progress',
      labelFor: 'progress',
      tip: 'Share of the work done',
    },
    progressControl(task, context).control,
  );

export const datesSection = (task, timing, viewModel, context) =>
  timing.summary
    ? section('Dates', fieldGrid(...summaryDatesFields(task, timing, context)))
    : section(
        'Dates',
        fieldGrid(startField(task, timing, viewModel, context), finishField(timing, context)),
        milestoneCheckbox(task, context),
      );
