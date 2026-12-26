export const MOBILE_PANES = Object.freeze([
  Object.freeze({ id: 'list', label: 'List' }),
  Object.freeze({ id: 'timeline', label: 'Timeline' }),
]);

export const DEFAULT_MOBILE_PANE = 'list';

const isMobilePane = (pane) => MOBILE_PANES.some((option) => option.id === pane);

export const normalizeMobilePane = (stored) => (isMobilePane(stored) ? stored : DEFAULT_MOBILE_PANE);

export const requireMobilePane = (pane) => {
  if (!isMobilePane(pane)) throw new RangeError(`Unknown pane "${pane}"`);
  return pane;
};
