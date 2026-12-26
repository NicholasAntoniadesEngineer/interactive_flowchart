import { svg } from '../dom.js';
import { half } from './barGeometry.js';
import { boundaryHandleWidth, columnBoundaries } from './columnResize.js';
import { todayOffset } from './gridModel.js';
import { headerTiers, pinnedLabelX } from './headerModel.js';

const TODAY_DOT_RATIO = 0.07;
const BOUNDARY_TIP = 'Drag to change column width, double-click resets';

const majorTier = (cells, tierHeight) =>
  svg(
    'g',
    { class: 'timeline-scale-tier' },
    cells.map((cell) => [
      svg('line', {
        class: 'timeline-scale-divider timeline-scale-divider--major',
        x1: cell.x,
        x2: cell.x,
        y1: 0,
        y2: tierHeight,
      }),
      cell.visible &&
        svg(
          'text',
          {
            class: 'timeline-scale-major',
            x: cell.labelX,
            y: half(tierHeight),
            dataset: { cellLeft: cell.x, cellRight: cell.x + cell.width, inset: cell.inset },
          },
          cell.label,
        ),
    ]),
  );

const minorLabel = (cell, centerY) =>
  svg(
    'text',
    {
      class: `timeline-scale-minor${cell.centered ? ' timeline-scale-minor--centered' : ''}`,
      x: cell.labelX,
      y: centerY,
    },
    cell.prefix && svg('tspan', { class: 'timeline-scale-weekday' }, `${cell.prefix} `),
    svg('tspan', {}, cell.label),
  );

const minorTier = (cells, tierHeight) =>
  svg(
    'g',
    { class: 'timeline-scale-tier' },
    cells.map((cell) => [
      svg('line', {
        class: 'timeline-scale-divider',
        x1: cell.x,
        x2: cell.x,
        y1: tierHeight,
        y2: tierHeight + tierHeight,
      }),
      cell.visible && minorLabel(cell, tierHeight + half(tierHeight)),
    ]),
  );

const todayMarker = (viewModel, tierHeight) => {
  const { scale, today, metrics } = viewModel;
  if (today < scale.start || today >= scale.end) return null;
  const x = todayOffset(scale, today);
  const bottom = metrics.headerHeight;
  return svg(
    'g',
    { class: 'timeline-scale-today' },
    svg('line', { class: 'timeline-today-line', x1: x, x2: x, y1: tierHeight, y2: bottom }),
    svg('circle', {
      class: 'timeline-today-dot',
      cx: x,
      cy: bottom,
      r: metrics.headerHeight * TODAY_DOT_RATIO,
    }),
  );
};

const boundaryHandles = (viewModel, tierHeight) => {
  const { scale, metrics } = viewModel;
  const boundaries = columnBoundaries(scale);
  if (boundaries.length === 0) return null;
  const width = boundaryHandleWidth({ basePixels: metrics.basePixels, scale, boundaries });
  return svg(
    'g',
    { class: 'timeline-scale-handles' },
    boundaries.map((boundary) =>
      svg('rect', {
        class: 'timeline-scale-handle',
        x: boundary.x - half(width),
        y: tierHeight,
        width,
        height: tierHeight,
        dataset: { boundaryDay: boundary.day, cellStart: boundary.cellStart, tip: BOUNDARY_TIP },
      }),
    ),
  );
};

export const renderHeader = (viewModel, { resizable }) => {
  const { scale, metrics } = viewModel;
  const height = metrics.headerHeight;
  const tierHeight = half(height);
  const tiers = headerTiers({ scale, basePixels: metrics.basePixels });
  return svg(
    'svg',
    {
      class: 'timeline-scale',
      width: scale.width,
      height,
      viewBox: `0 0 ${scale.width} ${height}`,
      'aria-hidden': 'true',
    },
    svg('rect', { class: 'timeline-scale-surface', width: scale.width, height }),
    majorTier(tiers.major, tierHeight),
    minorTier(tiers.minor, tierHeight),
    svg('line', {
      class: 'timeline-scale-divider',
      x1: 0,
      x2: scale.width,
      y1: tierHeight,
      y2: tierHeight,
    }),
    svg('line', {
      class: 'timeline-scale-divider timeline-scale-divider--major',
      x1: 0,
      x2: scale.width,
      y1: height,
      y2: height,
    }),
    todayMarker(viewModel, tierHeight),
    resizable && boundaryHandles(viewModel, tierHeight),
  );
};

export const pinMajorLabels = (headerSvg, offset) => {
  for (const label of headerSvg.querySelectorAll('.timeline-scale-major')) {
    const x = pinnedLabelX({
      left: Number(label.dataset.cellLeft),
      right: Number(label.dataset.cellRight),
      width: label.getComputedTextLength(),
      offset,
      inset: Number(label.dataset.inset),
    });
    label.setAttribute('x', String(x));
  }
};
