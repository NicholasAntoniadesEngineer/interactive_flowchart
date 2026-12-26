import { svg } from '../dom.js';
import { half } from './barGeometry.js';

export const HATCH_ID = 'timeline-hatch';
export const ARROW_ID = 'timeline-arrow';
export const CRITICAL_ARROW_ID = 'timeline-arrow-critical';

const HATCH_SPACING_RATIO = 0.2;
const HATCH_STRIPE_RATIO = 0.4;
const HATCH_ANGLE = 45;

export const markerUrl = (id) => `url(#${id})`;

const arrowMarker = (id, className, size) =>
  svg(
    'marker',
    {
      id,
      viewBox: `0 0 ${size} ${size}`,
      refX: size,
      refY: half(size),
      markerWidth: size,
      markerHeight: size,
      markerUnits: 'userSpaceOnUse',
      orient: 'auto',
    },
    svg('path', { class: className, d: `M 0 0 L ${size} ${half(size)} L 0 ${size} Z` }),
  );

const hatchPattern = (rowHeight) => {
  const spacing = rowHeight * HATCH_SPACING_RATIO;
  return svg(
    'pattern',
    {
      id: HATCH_ID,
      width: spacing,
      height: spacing,
      patternUnits: 'userSpaceOnUse',
      patternTransform: `rotate(${HATCH_ANGLE})`,
    },
    svg('rect', {
      class: 'timeline-hatch-stripe',
      width: spacing * HATCH_STRIPE_RATIO,
      height: spacing,
    }),
  );
};

export const renderDefs = ({ rowHeight, sizes }) =>
  svg(
    'defs',
    null,
    hatchPattern(rowHeight),
    arrowMarker(ARROW_ID, 'timeline-arrowhead', sizes.arrowSize),
    arrowMarker(CRITICAL_ARROW_ID, 'timeline-arrowhead timeline-arrowhead--critical', sizes.arrowSize),
  );
