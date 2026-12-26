import { findPhase, findTask } from '../../domain/chart.js';
import { addDependency, removeDependency } from '../../domain/chartEdits.js';
import { html } from '../dom.js';
import { button, chip, inline, section, selectInput } from './fields.js';
import { dependencyCandidates } from './inspectorModel.js';

const NO_LINK = '';

const predecessorChips = (task, chart, context, predecessors) =>
  html(
    'ul',
    { className: 'chip-list', 'aria-label': 'After' },
    predecessors.map((predecessor) =>
      chip({
        name: `remove-link-${predecessor.id}`,
        label: predecessor.name,
        tip: `Starts after "${predecessor.name}" finishes`,
        removeLabel: `Remove link to ${predecessor.name}`,
        removeTip: 'Remove this link',
        color: findPhase(chart, predecessor.phaseId)?.color,
        onRemove: () =>
          context.edit('Remove link', (current) => removeDependency(current, task.id, predecessor.id)),
      }),
    ),
  );

export const linksSection = (task, viewModel, context) => {
  const { chart } = viewModel;
  const candidates = dependencyCandidates(chart, task.id);
  const predecessors = task.dependsOn.map((id) => findTask(chart, id)).filter(Boolean);
  const addLink = selectInput({
    name: 'add-link',
    value: NO_LINK,
    label: 'Add link',
    tip: 'Pick a task that must finish first',
    disabled: candidates.length === 0,
    options: [
      { value: NO_LINK, label: 'Add link' },
      ...candidates.map((group) => ({
        label: group.phase.name,
        options: group.tasks.map((candidate) => ({ value: candidate.id, label: candidate.name })),
      })),
    ],
    onChange: (predecessorId) => {
      if (predecessorId === NO_LINK) return;
      context.edit('Add link', (current) => addDependency(current, task.id, predecessorId));
    },
  });
  return section(
    'Links',
    predecessors.length > 0
      ? predecessorChips(task, chart, context, predecessors)
      : html('p', { className: 'inspector-empty', 'data-tip': 'Tasks this one waits for' }, 'No links'),
    context.phone
      ? inline(
          addLink,
          button({
            name: 'pick-link',
            label: 'Pick on chart',
            iconName: 'link',
            tip: 'Tap the task this one waits for in the list or timeline',
            disabled: candidates.length === 0,
            onClick: () => context.touch.startLink(task.id),
          }),
        )
      : addLink,
  );
};
