import { PIXELS_PER_DAY_MAX, PIXELS_PER_DAY_MIN } from '../../app/columnSizes.js';
import { half } from './barGeometry.js';
import { zoomLevel } from './timeScale.js';
import { segmentsOf } from './timeUnits.js';

const HANDLE_WIDTH_RATIO = 0.8;
const PRECISION = 100;

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

export const clampPixelsPerDay = (pixelsPerDay) =>
  Math.round(clamp(pixelsPerDay, PIXELS_PER_DAY_MIN, PIXELS_PER_DAY_MAX) * PRECISION) / PRECISION;

export const columnBoundaries = (scale) => {
  const segments = segmentsOf(scale.level.minorUnit, scale.start, scale.end);
  return segments.slice(1).map((segment, index) => ({
    day: segment.start,
    cellStart: segments[index].start,
    x: scale.x(segment.start),
  }));
};

export const boundaryHandleWidth = ({ basePixels, scale, boundaries }) => {
  const narrowest = Math.min(
    ...boundaries.map((boundary) => boundary.day - boundary.cellStart),
  );
  return Math.min(basePixels * HANDLE_WIDTH_RATIO, half(narrowest * scale.level.pixelsPerDay));
};

export const resizedPixelsPerDay = ({ pixelsPerDay, cellDays, deltaX }) =>
  clampPixelsPerDay(pixelsPerDay + deltaX / cellDays);

export const storedPixelsPerDay = (pixelsPerDay, zoomId) =>
  pixelsPerDay === zoomLevel(zoomId).pixelsPerDay ? null : pixelsPerDay;

export const anchoredScrollLeft = ({ scrollLeft, anchorDay, scaleStart, from, to }) =>
  Math.max(0, scrollLeft + (anchorDay - scaleStart) * (to - from));
