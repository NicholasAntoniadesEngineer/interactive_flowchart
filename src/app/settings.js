import { isPhoneShell } from './shellClass.js';

export const FONT_FAMILIES = Object.freeze([
  {
    id: 'baskerville',
    label: 'Baskerville',
    stack: "Baskerville, 'Libre Baskerville', 'Baskerville Old Face', serif",
  },
  { id: 'system', label: 'System', stack: '-apple-system, BlinkMacSystemFont, system-ui, sans-serif' },
  { id: 'avenir', label: 'Avenir Next', stack: "'Avenir Next', Avenir, system-ui, sans-serif" },
  { id: 'georgia', label: 'Georgia', stack: 'Georgia, serif' },
  { id: 'palatino', label: 'Palatino', stack: "Palatino, 'Palatino Linotype', serif" },
]);

export const FONT_SIZES = Object.freeze([
  {
    id: 'small',
    label: 'Small',
    basePixels: 13,
    rowHeight: 30,
    headerHeight: 44,
    phoneBasePixels: 15,
    phoneRowHeight: 44,
    phoneHeaderHeight: 44,
  },
  {
    id: 'medium',
    label: 'Medium',
    basePixels: 15,
    rowHeight: 34,
    headerHeight: 48,
    phoneBasePixels: 17,
    phoneRowHeight: 48,
    phoneHeaderHeight: 48,
  },
  {
    id: 'large',
    label: 'Large',
    basePixels: 17,
    rowHeight: 40,
    headerHeight: 54,
    phoneBasePixels: 19,
    phoneRowHeight: 56,
    phoneHeaderHeight: 52,
  },
]);

export const THEMES = Object.freeze([
  { id: 'system', label: 'System', colorScheme: 'light dark' },
  { id: 'light', label: 'Light', colorScheme: 'light' },
  { id: 'dark', label: 'Dark', colorScheme: 'dark' },
]);

export const PANEL_POSITIONS = Object.freeze([
  { id: 'right', label: 'Right' },
  { id: 'bottom', label: 'Below' },
]);

export const SNAP_OPTIONS = Object.freeze([
  { id: 'on', label: 'On' },
  { id: 'off', label: 'Off' },
]);

export const SNAP_ON = 'on';

export const DEFAULT_SETTINGS = Object.freeze({
  fontFamily: 'baskerville',
  fontSize: 'medium',
  theme: 'system',
  panelPosition: 'right',
  snapLines: SNAP_ON,
});

const SETTING_OPTIONS = Object.freeze({
  fontFamily: FONT_FAMILIES,
  fontSize: FONT_SIZES,
  theme: THEMES,
  panelPosition: PANEL_POSITIONS,
  snapLines: SNAP_OPTIONS,
});

const optionById = (options, id, kind) => {
  const option = options.find((candidate) => candidate.id === id);
  if (!option) throw new RangeError(`Unknown ${kind} "${id}"`);
  return option;
};

export const normalizeSettings = (stored) =>
  Object.freeze(
    Object.fromEntries(
      Object.entries(SETTING_OPTIONS).map(([key, options]) => [
        key,
        options.some((option) => option.id === stored?.[key]) ? stored[key] : DEFAULT_SETTINGS[key],
      ]),
    ),
  );

export const resolveMetrics = (settings, shellClass, rowScale) => {
  if (typeof rowScale !== 'number' || !Number.isFinite(rowScale)) throw new TypeError('Metrics need a row scale');
  const size = optionById(FONT_SIZES, settings.fontSize, 'font size');
  const phone = isPhoneShell(shellClass);
  return Object.freeze({
    fontStack: optionById(FONT_FAMILIES, settings.fontFamily, 'font').stack,
    basePixels: phone ? size.phoneBasePixels : size.basePixels,
    queryPixels: size.basePixels,
    rowHeight: Math.round((phone ? size.phoneRowHeight : size.rowHeight) * rowScale),
    headerHeight: phone ? size.phoneHeaderHeight : size.headerHeight,
    colorScheme: optionById(THEMES, settings.theme, 'theme').colorScheme,
    panelPosition: optionById(PANEL_POSITIONS, settings.panelPosition, 'panel position').id,
  });
};

export const applyMetrics = (root, metrics) => {
  root.style.setProperty('--font-ui', metrics.fontStack);
  root.style.setProperty('--font-base', `${metrics.basePixels}px`);
  root.style.setProperty('--font-query', `${metrics.queryPixels}px`);
  root.style.setProperty('--row-height', `${metrics.rowHeight}px`);
  root.style.setProperty('--header-height', `${metrics.headerHeight}px`);
  root.style.setProperty('color-scheme', metrics.colorScheme);
  root.dataset.panelPosition = metrics.panelPosition;
};
