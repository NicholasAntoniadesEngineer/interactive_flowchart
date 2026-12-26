const LEAD_DAYS = 7;
const TRAIL_DAYS = 28;

export const ZOOM_LEVELS = Object.freeze([
  { id: 'day', label: 'Days', pixelsPerDay: 36, minorUnit: 'day', majorUnit: 'month' },
  { id: 'week', label: 'Weeks', pixelsPerDay: 14, minorUnit: 'week', majorUnit: 'month' },
  { id: 'month', label: 'Months', pixelsPerDay: 4, minorUnit: 'month', majorUnit: 'year' },
]);

export const DEFAULT_ZOOM = 'week';

const DAYS_PER_WEEK = 7;
const MIN_LABELLED_WEEK_PIXELS = 64;
const MIN_LABELLED_DAY_PIXELS = 24;

const REFINEMENTS = Object.freeze([
  { from: 'month', minor: 'week', major: 'month', days: DAYS_PER_WEEK, minPixels: MIN_LABELLED_WEEK_PIXELS },
  { from: 'week', minor: 'day', major: 'month', days: 1, minPixels: MIN_LABELLED_DAY_PIXELS },
]);

export const unitsFor = (level, pixelsPerDay) =>
  REFINEMENTS.reduce(
    (units, step) =>
      units.minorUnit === step.from && pixelsPerDay * step.days >= step.minPixels
        ? { minorUnit: step.minor, majorUnit: step.major }
        : units,
    { minorUnit: level.minorUnit, majorUnit: level.majorUnit },
  );

export const zoomLevel = (zoomId) => {
  const level = ZOOM_LEVELS.find((candidate) => candidate.id === zoomId);
  if (!level) throw new RangeError(`Unknown zoom "${zoomId}"`);
  return level;
};

export const createTimeScale = ({ projectStart, projectEnd, zoomId, pixelsPerDay = null }) => {
  const baseLevel = zoomLevel(zoomId);
  const effectivePixelsPerDay = pixelsPerDay ?? baseLevel.pixelsPerDay;
  const level = Object.freeze({
    ...baseLevel,
    ...unitsFor(baseLevel, effectivePixelsPerDay),
    defaultPixelsPerDay: baseLevel.pixelsPerDay,
    pixelsPerDay: effectivePixelsPerDay,
    customWidth: pixelsPerDay !== null,
  });
  const start = projectStart - LEAD_DAYS;
  const end = projectEnd + TRAIL_DAYS;
  return Object.freeze({
    level,
    start,
    end,
    width: (end - start) * level.pixelsPerDay,
    x: (day) => (day - start) * level.pixelsPerDay,
    dayAt: (x) => start + Math.floor(x / level.pixelsPerDay),
    nearestDayAt: (x) => start + Math.round(x / level.pixelsPerDay),
  });
};

export const rescaleTime = (scale, pixelsPerDay, zoomId = scale.level.id) =>
  createTimeScale({
    projectStart: scale.start + LEAD_DAYS,
    projectEnd: scale.end - TRAIL_DAYS,
    zoomId,
    pixelsPerDay,
  });
