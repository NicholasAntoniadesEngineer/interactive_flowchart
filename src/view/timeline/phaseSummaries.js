import { svg } from '../dom.js';
import { bracketPath, summaryGeometry } from './barGeometry.js';

export const renderPhaseSummaries = (viewModel, sizes) =>
  svg(
    'g',
    { class: 'timeline-summaries', 'aria-hidden': 'true' },
    viewModel.rows
      .filter((row) => row.kind === 'phase' && row.collapsed)
      .map((row) => {
        const span = viewModel.schedule.phases.get(row.id);
        if (!span) return null;
        return svg('path', {
          class: 'timeline-summary',
          style: { '--phase-color': row.phase.color },
          d: bracketPath(summaryGeometry({ span, row, scale: viewModel.scale, sizes })),
        });
      }),
  );
