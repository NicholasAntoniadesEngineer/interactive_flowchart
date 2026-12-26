import { ZOOM_LEVELS } from '../view/timeline/timeScale.js';

export const PIXELS_PER_DAY_MIN = 2;
export const PIXELS_PER_DAY_MAX = 160;
export const TABLE_WIDTH_MIN = 120;
export const TABLE_WIDTH_MAX = 900;

export const DEFAULT_COLUMN_SIZES = Object.freeze({ pixelsPerDay: {}, tableWidth: null });

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

const isUsableNumber = (value) => typeof value === 'number' && Number.isFinite(value);

export const normalizeColumnSizes = (stored) =>
  Object.freeze({
    pixelsPerDay: Object.freeze(
      Object.fromEntries(
        ZOOM_LEVELS.filter((level) => isUsableNumber(stored?.pixelsPerDay?.[level.id])).map(
          (level) => [
            level.id,
            clamp(stored.pixelsPerDay[level.id], PIXELS_PER_DAY_MIN, PIXELS_PER_DAY_MAX),
          ],
        ),
      ),
    ),
    tableWidth: isUsableNumber(stored?.tableWidth)
      ? clamp(stored.tableWidth, TABLE_WIDTH_MIN, TABLE_WIDTH_MAX)
      : null,
  });

export const withPixelsPerDay = (columnSizes, zoomId, pixelsPerDay) => {
  const next = { ...columnSizes.pixelsPerDay };
  if (pixelsPerDay === null) delete next[zoomId];
  else next[zoomId] = pixelsPerDay;
  return normalizeColumnSizes({ ...columnSizes, pixelsPerDay: next });
};

export const withTableWidth = (columnSizes, tableWidth) =>
  normalizeColumnSizes({ ...columnSizes, tableWidth });

export const applyColumnSizes = (root, columnSizes) => {
  if (columnSizes.tableWidth === null) root.style.removeProperty('--table-width-custom');
  else root.style.setProperty('--table-width-custom', `${columnSizes.tableWidth}px`);
};
