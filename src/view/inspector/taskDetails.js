import { findPhase } from '../../domain/chart.js';
import { datalist, field, fieldGrid, section, textArea, textInput } from './fields.js';
import {
  distinctOwners,
  findPhaseByName,
  moveTasksToGroup,
  parseFreeText,
  parseOptionalText,
  nestingOf,
  parseRequiredText,
} from './inspectorModel.js';
import { insideField } from './taskNesting.js';
import { editTask } from './taskSchedule.js';

export const OWNER_LIST_ID = 'inspector-owner-options';
export const GROUP_LIST_ID = 'inspector-group-options';
const DOCK_ORDER = Object.freeze(['group', 'inside', 'owner', 'cost', 'notes']);
const PHONE_ORDER = Object.freeze(['group', 'owner', 'notes', 'cost']);

export const groupOptions = (chart) =>
  datalist(
    GROUP_LIST_ID,
    chart.phases.map((phase) => phase.name),
  );

export const ownerOptions = (chart) => datalist(OWNER_LIST_ID, distinctOwners(chart));

export const detailsSection = (task, viewModel, context) => {
  const { chart } = viewModel;
  const phase = findPhase(chart, task.phaseId);
  const nesting = nestingOf(chart, task.id);
  const fields = {
    inside: () => (nesting.parent ? insideField(nesting, context) : null),
    group: () =>
      field(context, {
        name: 'group',
        label: 'Group',
        tip: 'Group that holds the task',
        control: textInput(context, {
          name: 'group',
          value: phase?.name ?? '',
          list: GROUP_LIST_ID,
          tip: 'Type a group name; a new name creates the group',
          parse: parseRequiredText,
          equals: (name) => findPhaseByName(chart, name)?.id === task.phaseId,
          apply: (name) => context.edit('Change group', moveTasksToGroup([task.id], name)),
        }),
      }),
    owner: () =>
      field(context, {
        name: 'owner',
        label: 'Owner',
        tip: 'Person responsible',
        control: textInput(context, {
          name: 'owner',
          value: task.owner,
          list: OWNER_LIST_ID,
          tip: 'Type or pick the person responsible',
          placeholder: 'Add owner',
          parse: parseOptionalText,
          apply: (owner) => editTask(context, 'Change owner', task.id, { owner }),
        }),
      }),
    cost: () =>
      field(context, {
        name: 'cost',
        label: 'Cost',
        tip: 'Free-text cost or budget',
        control: textInput(context, {
          name: 'cost',
          value: task.cost,
          tip: 'Type a cost or budget',
          placeholder: 'Add cost',
          parse: parseOptionalText,
          apply: (cost) => editTask(context, 'Change cost', task.id, { cost }),
        }),
      }),
    notes: () =>
      field(context, {
        name: 'notes',
        label: 'Notes',
        tip: 'Free-text notes',
        control: textArea(context, {
          name: 'notes',
          value: task.notes,
          tip: 'Type notes (Cmd+Enter to save)',
          placeholder: 'Add notes',
          parse: parseFreeText,
          apply: (notes) => editTask(context, 'Edit notes', task.id, { notes }),
        }),
      }),
  };
  return section(
    'Details',
    fieldGrid(...(context.phone ? PHONE_ORDER : DOCK_ORDER).map((key) => fields[key]())),
    groupOptions(chart),
    ownerOptions(chart),
  );
};
