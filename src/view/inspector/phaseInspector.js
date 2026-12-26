import { GAP_ROWS_MAX, GAP_ROWS_MIN } from '../../domain/chart.js';
import { MOVE_DOWN, MOVE_UP, movePhase, updatePhase } from '../../domain/chartEdits.js';
import { html } from '../dom.js';
import { withShortcut } from '../shortcuts.js';
import { formatDateRange, joinSummary } from '../format.js';
import { actionRow, button, field, fieldGrid, section, spacer, textInput } from './fields.js';
import { formatTaskCount } from './inspectorFormat.js';
import { parseRequiredText, parseWholeNumber, phaseMovement, phaseSummary } from './inspectorModel.js';
import { detailFact, peekRow, rangeFact } from './phoneFrame.js';

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const COLOR_MESSAGE = 'Invalid colour';
const COLOR_NAME = 'color';
const GAP_NAME = 'gapRows';
const DOCK_ICONS = Object.freeze({ up: 'up', down: 'down', tone: 'ghost' });
const PHONE_ICONS = Object.freeze({ up: 'moveUp', down: 'moveDown', tone: 'default' });

const summaryOf = ({ taskCount, span }) =>
  joinSummary(formatTaskCount(taskCount), span ? formatDateRange(span.start, span.finish) : null);

const parseColor = (raw) =>
  HEX_COLOR_PATTERN.test(raw) ? { value: raw.toLowerCase() } : { error: COLOR_MESSAGE };

const editPhase = (context, label, phaseId, patch) =>
  context.edit(label, (chart) => updatePhase(chart, phaseId, patch));

const nameInput = (phase, context) =>
  textInput(context, {
    name: 'name',
    value: phase.name,
    className: 'inspector-title-input',
    'aria-label': 'Group name',
    tip: 'Rename the group',
    parse: parseRequiredText,
    apply: (name) => editPhase(context, 'Rename group', phase.id, { name }),
  });

const colourInput = (phase, context) =>
  textInput(context, {
    name: COLOR_NAME,
    type: 'color',
    value: phase.color,
    className: 'input-color',
    tip: 'Pick the group colour',
    parse: parseColor,
    apply: (color) => editPhase(context, 'Change group colour', phase.id, { color }),
  });

const gapInput = (phase, context) =>
  textInput(context, {
    name: GAP_NAME,
    type: 'number',
    value: phase.gapRows,
    min: GAP_ROWS_MIN,
    max: GAP_ROWS_MAX,
    step: 1,
    inputMode: 'numeric',
    className: 'input-number',
    tip: 'Empty rows above this group',
    parse: (raw) => parseWholeNumber(raw, GAP_ROWS_MIN, GAP_ROWS_MAX),
    apply: (gapRows) => editPhase(context, 'Change space above', phase.id, { gapRows }),
  });

const gapField = (phase, context) =>
  field(context, {
    name: GAP_NAME,
    label: 'Space above',
    tip: 'Empty rows above this group',
    control: gapInput(phase, context),
  });

const moveButtons = (phase, viewModel, context, icons) => {
  const movement = phaseMovement(viewModel.chart, phase.id);
  const move = (offset) => () => context.edit('Move group', (chart) => movePhase(chart, phase.id, offset));
  return [
    button({
      name: 'move-up',
      iconName: icons.up,
      tone: icons.tone,
      ariaLabel: 'Move up',
      tip: withShortcut('Move above the previous group', 'moveUp'),
      disabled: !movement.canMoveUp,
      onClick: move(MOVE_UP),
    }),
    button({
      name: 'move-down',
      iconName: icons.down,
      tone: icons.tone,
      ariaLabel: 'Move down',
      tip: withShortcut('Move below the next group', 'moveDown'),
      disabled: !movement.canMoveDown,
      onClick: move(MOVE_DOWN),
    }),
  ];
};

const addTaskButton = (phase, context, select) =>
  button({
    name: 'add-task',
    label: 'Add task',
    iconName: 'plus',
    tip: 'Add a task at the end of this group',
    onClick: () => context.actions.addTask({ phaseId: phase.id, select }),
  });

const deleteButton = (phase, context) =>
  button({
    name: 'delete',
    label: 'Delete',
    tone: 'danger',
    tip: 'Delete this group and its tasks (Delete)',
    onClick: () => context.actions.deletePhase(phase.id),
  });

const dockPanel = (phase, viewModel, context) => ({
  kicker: 'Group',
  color: phase.color,
  title: nameInput(phase, context),
  titleName: 'name',
  summary: summaryOf(phaseSummary(viewModel.chart, viewModel.schedule, phase.id)),
  sections: [
    section(
      'Details',
      fieldGrid(
        field(context, {
          name: COLOR_NAME,
          label: 'Colour',
          tip: 'Colour of the group bars',
          control: colourInput(phase, context),
        }),
        gapField(phase, context),
      ),
    ),
  ],
  actions: actionRow(
    addTaskButton(phase, context, false),
    moveButtons(phase, viewModel, context, DOCK_ICONS),
    spacer(),
    deleteButton(phase, context),
  ),
});

const phonePanel = (phase, viewModel, context) => {
  const summary = phaseSummary(viewModel.chart, viewModel.schedule, phase.id);
  return {
    color: phase.color,
    facts: [
      summary.span ? rangeFact(summary.span.start, summary.span.finish) : null,
      detailFact(formatTaskCount(summary.taskCount)),
    ],
    factsTip: 'Task count and scheduled dates',
    title: nameInput(phase, context),
    titleName: 'name',
    peek: [
      peekRow(
        {
          className: 'inspector-peek-extra',
          label: 'Colour',
          labelFor: COLOR_NAME,
          tip: 'Colour of the group bars',
          error: context.errorFor(COLOR_NAME),
        },
        colourInput(phase, context),
      ),
    ],
    sections: [
      section('Details', fieldGrid(gapField(phase, context))),
      section(
        'Arrange',
        html('div', { className: 'inspector-arrange' }, moveButtons(phase, viewModel, context, PHONE_ICONS)),
        actionRow(addTaskButton(phase, context, true), spacer(), deleteButton(phase, context)),
      ),
    ],
    navigation: true,
  };
};

export const phasePanel = (phase, viewModel, context) =>
  context.phone ? phonePanel(phase, viewModel, context) : dockPanel(phase, viewModel, context);
