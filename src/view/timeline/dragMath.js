import { MAX_DURATION } from '../../domain/chart.js';

export const DRAG_THRESHOLD = 4;
export const MINIMUM_DURATION = 1;

export const exceedsThreshold = (deltaX, deltaY) => Math.hypot(deltaX, deltaY) >= DRAG_THRESHOLD;

export const dayShift = (deltaX, pixelsPerDay) => Math.round(deltaX / pixelsPerDay) || 0;

export const resizedDuration = ({ start, end, deltaX, pixelsPerDay, calendar }) =>
  Math.min(
    MAX_DURATION,
    Math.max(MINIMUM_DURATION, calendar.workdaysBetween(start, end + dayShift(deltaX, pixelsPerDay))),
  );

export const EDGE_SCROLL_ZONE_PX = 32;
export const EDGE_SCROLL_STEP_PX = 12;

export const edgeScrollStep = ({ x, travel, start, end }) => {
  if (travel < 0 && x < start + EDGE_SCROLL_ZONE_PX) return -EDGE_SCROLL_STEP_PX;
  if (travel > 0 && x > end - EDGE_SCROLL_ZONE_PX) return EDGE_SCROLL_STEP_PX;
  return 0;
};

export const VERTICAL_BIAS = 2;
export const AXIS_DECISION_PX = 12;

export const isVerticalDrag = (travelX, travelY) => Math.abs(travelY) > Math.abs(travelX) * VERTICAL_BIAS;

const clearlySideways = (travelX, travelY) =>
  Math.abs(travelX) >= DRAG_THRESHOLD && Math.abs(travelX) >= Math.abs(travelY) * VERTICAL_BIAS;

export const axisDecided = (travelX, travelY) =>
  clearlySideways(travelX, travelY) || Math.hypot(travelX, travelY) >= AXIS_DECISION_PX;

export const verticalScrollStep = ({ y, start, end }) => {
  if (y < start + EDGE_SCROLL_ZONE_PX) return -EDGE_SCROLL_STEP_PX;
  if (y > end - EDGE_SCROLL_ZONE_PX) return EDGE_SCROLL_STEP_PX;
  return 0;
};
