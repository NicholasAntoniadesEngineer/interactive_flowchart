import { html } from '../dom.js';
import { groupSpans } from './rowLayout.js';

const pixels = (value) => `${value}px`;

const BROWSE_MODE = 'browse';

const groupLabel = (span, { actions, touch }) =>
  html(
    'div',
    {
      class: 'timeline-group',
      style: { top: pixels(span.top), height: pixels(span.height), '--row-span': pixels(span.row.height) },
    },
    html(
      'button',
      {
        type: 'button',
        class: 'timeline-group-label',
        tabIndex: -1,
        'aria-label': `Select group ${span.row.phase.name}`,
        'data-tip': 'Select this group',
        onClick: () => {
          if (touch.mode().kind === BROWSE_MODE) actions.selectPhase(span.row.id);
        },
      },
      html('span', {
        class: 'timeline-group-swatch',
        style: { '--phase-color': span.row.phase.color },
        'aria-hidden': 'true',
      }),
      html('span', { class: 'timeline-group-name' }, span.row.phase.name),
    ),
  );

export const renderPhaseLabels = (viewModel, handlers) =>
  html(
    'div',
    { class: 'timeline-groups' },
    groupSpans(viewModel.rows).map((span) => groupLabel(span, handlers)),
  );
