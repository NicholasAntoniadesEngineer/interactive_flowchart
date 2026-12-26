export const ROW_SCALE_DEFAULT = 1;
export const ROW_SCALE_MIN = 0.6;
export const ROW_SCALE_MAX = 2.5;
const SCALE_PRECISION = 100;

export const clampRowScale = (scale) => {
  if (typeof scale !== 'number' || !Number.isFinite(scale)) throw new TypeError('Row scale must be a number');
  return Math.round(Math.min(ROW_SCALE_MAX, Math.max(ROW_SCALE_MIN, scale)) * SCALE_PRECISION) / SCALE_PRECISION;
};

export const normalizeRowScale = (stored) =>
  typeof stored === 'number' && Number.isFinite(stored) ? clampRowScale(stored) : ROW_SCALE_DEFAULT;

export const TIMELINE_SIDES = Object.freeze(['before', 'after', 'below']);
export const NO_EXTENT = Object.freeze({ before: 0, after: 0, below: 0 });

export const extendedTimeline = (extent, side, days) => {
  if (!TIMELINE_SIDES.includes(side)) throw new RangeError(`Unknown timeline side "${side}"`);
  if (!Number.isInteger(days) || days <= 0) throw new RangeError('Timeline extension must be a positive whole number');
  return Object.freeze({ ...extent, [side]: extent[side] + days });
};
