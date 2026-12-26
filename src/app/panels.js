export const PANELS = Object.freeze(['list', 'editor']);

export const DEFAULT_COLLAPSED_PANELS = Object.freeze(
  Object.fromEntries(PANELS.map((panel) => [panel, false])),
);

export const requirePanel = (panel) => {
  if (!PANELS.includes(panel)) throw new RangeError(`Unknown panel "${panel}"`);
  return panel;
};

export const normalizeCollapsedPanels = (stored) =>
  Object.freeze(Object.fromEntries(PANELS.map((panel) => [panel, stored?.[panel] === true])));

export const togglePanelIn = (collapsedPanels, panel) =>
  Object.freeze({ ...collapsedPanels, [requirePanel(panel)]: !collapsedPanels[panel] });
