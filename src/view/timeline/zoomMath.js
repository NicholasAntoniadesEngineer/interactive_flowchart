import { clampPixelsPerDay, storedPixelsPerDay } from './columnResize.js';
import { ZOOM_LEVELS } from './timeScale.js';

export const FIT_SPAN_SHARE = 0.75;
export const FIT_LEAD_SHARE = 0.1;
export const ZOOM_STEP = 1.15;

const logDistance = (left, right) => Math.abs(Math.log(left / right));

export const nearestZoomId = (pixelsPerDay) =>
  ZOOM_LEVELS.reduce((best, level) =>
    logDistance(level.pixelsPerDay, pixelsPerDay) < logDistance(best.pixelsPerDay, pixelsPerDay) ? level : best,
  ).id;

const zoomFor = (pixelsPerDay) => {
  const clamped = clampPixelsPerDay(pixelsPerDay);
  const zoomId = nearestZoomId(clamped);
  return Object.freeze({ zoomId, pixelsPerDay: clamped, stored: storedPixelsPerDay(clamped, zoomId) });
};

export const fitZoom = ({ projectStart, projectEnd, width }) =>
  zoomFor((width * FIT_SPAN_SHARE) / Math.max(projectEnd - projectStart, 1));

export const pinchZoom = ({ pixelsPerDay, factor }) => zoomFor(pixelsPerDay * factor);

export const fitScrollLeft = ({ startX, width, gutter }) => startX - gutter - width * FIT_LEAD_SHARE;
