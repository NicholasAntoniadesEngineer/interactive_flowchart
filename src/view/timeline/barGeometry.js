import { fitsWithin } from './textMetrics.js';

const HALVES = 2;
const BAR_HEIGHT_RATIO = 0.58;
const MILESTONE_RATIO = 0.52;
const SUMMARY_HEIGHT_RATIO = 0.18;
const SUMMARY_TICK_RATIO = 0.13;
const BAR_RADIUS_RATIO = 0.12;
const HALO_INSET_RATIO = 0.11;
const CRITICAL_INSET_RATIO = 0.05;
const LINK_OFFSET_RATIO = 0.4;
const LINK_DOT_RATIO = 0.12;
const LINK_HIT_RATIO = 0.2;
const LABEL_GAP_RATIO = 0.62;
const LABEL_INSET_RATIO = 0.18;
const RESIZE_HANDLE_RATIO = 0.36;
const PIN_SIZE_RATIO = 0.18;
const DEPENDENCY_STUB_RATIO = 0.3;
const ARROW_SIZE_RATIO = 0.2;
const ARROW_HIT_RATIO = 0.3;
const ROUTE_HANDLE_RATIO = 0.11;
const ROUTE_HANDLE_HIT_RATIO = 0.3;
const ROUTE_SNAP_RATIO = 0.2;
const CHECK_SIZE_RATIO = 0.24;
const TOUCH_LINK_OFFSET_RATIO = 0.62;
const TOUCH_LINK_HIT_RATIO = 0.45;
const TOUCH_LABEL_GAP_RATIO = 0.95;
const TOUCH_RESIZE_HANDLE_RATIO = 0.45;
const COMPACT_LABEL_GAP_RATIO = 0.15;
const GRIP_WIDTH_RATIO = 0.12;
const GRIP_REACH_RATIO = 0.36;

const POINTER_RATIOS = Object.freeze({
  fine: {
    linkOffset: LINK_OFFSET_RATIO,
    linkHit: LINK_HIT_RATIO,
    labelGap: LABEL_GAP_RATIO,
    resizeHandle: RESIZE_HANDLE_RATIO,
  },
  coarse: {
    linkOffset: TOUCH_LINK_OFFSET_RATIO,
    linkHit: TOUCH_LINK_HIT_RATIO,
    labelGap: TOUCH_LABEL_GAP_RATIO,
    resizeHandle: TOUCH_RESIZE_HANDLE_RATIO,
  },
});

export const half = (value) => value / HALVES;

export const REGULAR_LAYOUT = Object.freeze({ compact: false, touchTarget: null });

export const compactLayout = (touchTarget) => Object.freeze({ compact: true, touchTarget });

export const barMetrics = (rowHeight, { coarse = false, compact = false } = {}) => {
  const pointer = coarse ? POINTER_RATIOS.coarse : POINTER_RATIOS.fine;
  return Object.freeze({
    barHeight: rowHeight * BAR_HEIGHT_RATIO,
    milestoneSize: rowHeight * MILESTONE_RATIO,
    summaryHeight: rowHeight * SUMMARY_HEIGHT_RATIO,
    summaryTick: rowHeight * SUMMARY_TICK_RATIO,
    barRadius: rowHeight * BAR_RADIUS_RATIO,
    haloInset: rowHeight * HALO_INSET_RATIO,
    criticalInset: rowHeight * CRITICAL_INSET_RATIO,
    linkOffset: rowHeight * pointer.linkOffset,
    linkDot: rowHeight * LINK_DOT_RATIO,
    linkHit: rowHeight * pointer.linkHit,
    labelGap: rowHeight * (compact ? COMPACT_LABEL_GAP_RATIO : pointer.labelGap),
    labelInset: rowHeight * LABEL_INSET_RATIO,
    resizeHandle: rowHeight * pointer.resizeHandle,
    gripWidth: rowHeight * GRIP_WIDTH_RATIO,
    gripReach: rowHeight * GRIP_REACH_RATIO,
    pinSize: rowHeight * PIN_SIZE_RATIO,
    dependencyStub: rowHeight * DEPENDENCY_STUB_RATIO,
    arrowSize: rowHeight * ARROW_SIZE_RATIO,
    arrowHit: rowHeight * ARROW_HIT_RATIO,
    routeHandle: rowHeight * ROUTE_HANDLE_RATIO,
    routeHandleHit: rowHeight * ROUTE_HANDLE_HIT_RATIO,
    routeSnap: rowHeight * ROUTE_SNAP_RATIO,
    checkSize: rowHeight * CHECK_SIZE_RATIO,
  });
};

export const rowCenter = (row) => row.top + half(row.height);

export const isPointShape = (task, span) => task.milestone || span.end <= span.start;

export const taskGeometry = ({ task, span, row, scale, sizes }) => {
  const centerY = rowCenter(row);
  if (isPointShape(task, span)) {
    const centerX = scale.x(span.start);
    const radius = half(sizes.milestoneSize);
    return Object.freeze({
      point: true,
      centerX,
      centerY,
      radius,
      left: centerX - radius,
      right: centerX + radius,
      width: sizes.milestoneSize,
      top: centerY - radius,
      height: sizes.milestoneSize,
    });
  }
  const left = scale.x(span.start);
  const right = scale.x(span.end);
  return Object.freeze({
    point: false,
    centerX: half(left + right),
    centerY,
    radius: half(sizes.barHeight),
    left,
    right,
    width: right - left,
    top: centerY - half(sizes.barHeight),
    height: sizes.barHeight,
  });
};

export const labelPlacement = ({ text, geometry, sizes, basePixels, reserve }) => {
  const room = geometry.width - reserve;
  const inside =
    !geometry.point && fitsWithin({ text, width: room, basePixels, padding: sizes.labelInset });
  return inside
    ? { inside: true, x: geometry.left + sizes.labelInset }
    : { inside: false, x: geometry.right + sizes.labelGap };
};

export const isResizable = (geometry, span) => !geometry.point && !span.summary;

export const hitBox = ({ geometry, row, minimum }) => {
  const width = Math.max(geometry.width, minimum);
  return Object.freeze({ x: geometry.centerX - half(width), y: row.top, width, height: row.height });
};

export const regularHandleBox = ({ geometry, sizes }) => {
  const inside = Math.min(half(sizes.resizeHandle), half(geometry.width));
  return Object.freeze({
    x: geometry.right - inside,
    y: geometry.top,
    width: inside + half(sizes.resizeHandle),
    height: geometry.height,
  });
};

export const compactHandleBox = ({ geometry, row, width }) => {
  const inside = Math.min(half(geometry.width), half(width));
  return Object.freeze({ x: geometry.right - inside, y: row.top, width, height: row.height });
};

export const gripBox = ({ geometry, sizes }) =>
  Object.freeze({
    x: geometry.right - half(sizes.gripWidth),
    y: geometry.centerY - sizes.gripReach,
    width: sizes.gripWidth,
    height: sizes.gripReach + sizes.gripReach,
  });

export const summaryGeometry = ({ span, row, scale, sizes }) => {
  const top = rowCenter(row) - half(sizes.summaryHeight);
  return Object.freeze({
    left: scale.x(span.start),
    right: scale.x(span.end),
    top,
    bottom: top + sizes.summaryHeight,
    tick: sizes.summaryTick,
  });
};

export const taskSummaryGeometry = ({ geometry, sizes }) => {
  const top = geometry.centerY - half(sizes.summaryHeight);
  return Object.freeze({
    left: geometry.left,
    right: geometry.right,
    top,
    bottom: top + sizes.summaryHeight,
    tick: sizes.summaryTick,
  });
};

export const bracketPath = ({ left, right, top, bottom, tick }) => {
  if (right - left < tick * HALVES) {
    return `M ${left} ${top} H ${right} V ${bottom} H ${left} Z`;
  }
  return [
    `M ${left} ${top}`,
    `H ${right}`,
    `V ${bottom + tick}`,
    `L ${right - tick} ${bottom}`,
    `H ${left + tick}`,
    `L ${left} ${bottom + tick}`,
    'Z',
  ].join(' ');
};

export const diamondPath = (centerX, centerY, radius) =>
  [
    `M ${centerX} ${centerY - radius}`,
    `L ${centerX + radius} ${centerY}`,
    `L ${centerX} ${centerY + radius}`,
    `L ${centerX - radius} ${centerY}`,
    'Z',
  ].join(' ');

export const rowAtOffset = (rows, y) =>
  rows.find((row) => y >= row.top && y < row.top + row.height) ?? null;
