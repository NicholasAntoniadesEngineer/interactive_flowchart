import { svg } from '../dom.js';
import { gridLines, todayOffset } from './gridModel.js';

const isSelectedRow = (row, { selection, selectedTaskIds }) =>
  row.kind === 'task'
    ? selectedTaskIds.has(row.id)
    : selection?.kind === 'phase' && selection.id === row.id;

const rowBands = (rows, width, viewModel) =>
  rows.map((row) =>
    [
      row.kind === 'phase' &&
        svg('rect', { class: 'timeline-row-band', x: 0, y: row.top, width, height: row.height }),
      isSelectedRow(row, viewModel) &&
        svg('rect', { class: 'timeline-row-selected', x: 0, y: row.top, width, height: row.height }),
    ],
  );

const slotLines = (width, height, rowHeight) =>
  Array.from({ length: Math.floor(height / rowHeight) }, (_, slot) => {
    const y = (slot + 1) * rowHeight;
    return svg('line', { class: 'timeline-row-divider', x1: 0, x2: width, y1: y, y2: y });
  });

const verticalLines = (scale, height) =>
  gridLines(scale).map((line) =>
    svg('line', {
      class: line.major ? 'timeline-gridline timeline-gridline--major' : 'timeline-gridline',
      x1: line.x,
      x2: line.x,
      y1: 0,
      y2: height,
    }),
  );

const todayLine = (scale, today, height) => {
  if (today < scale.start || today >= scale.end) return null;
  const x = todayOffset(scale, today);
  return svg('line', { class: 'timeline-today-line', x1: x, x2: x, y1: 0, y2: height });
};

export const renderGrid = (viewModel, height) => {
  const { scale, rows, today } = viewModel;
  return svg(
    'g',
    { class: 'timeline-grid', 'aria-hidden': 'true' },
    rowBands(rows, scale.width, viewModel),
    slotLines(scale.width, height, viewModel.metrics.rowHeight),
    verticalLines(scale, height),
    todayLine(scale, today, height),
  );
};
