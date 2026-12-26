import { html } from '../dom.js';
import { timelineChart } from './timelineChart.js';

const CONTINUED_SUFFIX = ' (continued)';

const labelRow = ({ row, continued }) => {
  if (row.kind === 'phase') {
    return html(
      'div',
      { class: 'print-label-row print-label-group', style: { '--group-color': row.phase.color } },
      html('span', { class: 'print-label-swatch', 'aria-hidden': 'true' }),
      html('span', { class: 'print-label-name' }, continued ? `${row.phase.name}${CONTINUED_SUFFIX}` : row.phase.name),
    );
  }
  const classes = ['print-label-row'];
  if (row.summary) classes.push('is-summary');
  if (row.milestone) classes.push('is-milestone');
  return html(
    'div',
    { class: classes.join(' '), style: { '--depth': String(row.depth) } },
    html('span', { class: 'print-label-number' }, String(row.number)),
    html('span', { class: 'print-label-name' }, row.task.name),
  );
};

export const timelinePage = ({ entries, layout, today, globalIndex, rowsById }) =>
  html(
    'div',
    {
      class: 'print-timeline',
      style: {
        '--print-label-width': `${layout.labelWidth}px`,
        '--print-row-height': `${layout.metrics.rowHeight}px`,
      },
    },
    html(
      'div',
      { class: 'print-labels' },
      html(
        'div',
        { class: 'print-label-head' },
        html('span', { class: 'print-label-number' }, '#'),
        html('span', { class: 'print-label-name' }, 'Task'),
      ),
      entries.map(labelRow),
    ),
    timelineChart({
      entries,
      scale: layout.scale,
      metrics: layout.metrics,
      width: layout.chartWidth,
      today,
      globalIndex,
      rowsById,
    }),
  );
