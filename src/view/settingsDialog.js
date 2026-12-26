import { FONT_FAMILIES, FONT_SIZES, PANEL_POSITIONS, SNAP_OPTIONS, THEMES } from '../app/settings.js';
import { setSkipWeekends } from '../domain/chartEdits.js';
import { backdropCloser, createFocusReturn, focusOpened } from './dialogs.js';
import { html, mount } from './dom.js';
import { icon } from './icons.js';
import { createSegmented } from './segmented.js';

const TITLE_ID = 'settings-title';
const FONT_SELECT_ID = 'settings-font';

const SIZE_TIPS = Object.freeze({
  small: 'Use small text and compact rows',
  medium: 'Use medium text and rows',
  large: 'Use large text and tall rows',
});
const THEME_TIPS = Object.freeze({
  system: 'Follow the light or dark setting of this device',
  light: 'Always use the light appearance',
  dark: 'Always use the dark appearance',
});
const PANEL_TIPS = Object.freeze({
  right: 'Show the task editor beside the chart',
  bottom: 'Show the task editor below the chart',
});

const WEEKEND_OPTIONS = Object.freeze([
  { id: 'count', label: 'Count them' },
  { id: 'skip', label: 'Skip them' },
]);
const WEEKEND_TIPS = Object.freeze({
  count: 'Tasks run through weekends: every day counts',
  skip: 'Tasks pause over weekends: only Monday to Friday count',
});
const SKIP_WEEKENDS = 'skip';
const GRID_OPTIONS = Object.freeze([
  { id: 'shown', label: 'Show' },
  { id: 'hidden', label: 'Hide' },
]);
const GRID_TIPS = Object.freeze({
  shown: 'Show faint lines for dates and rows in the chart',
  hidden: 'Hide the date and row lines in the chart',
});
const GRID_SHOWN = 'shown';
const SNAP_TIPS = Object.freeze({
  on: 'Snap a dragged link line onto other link lines and row centres',
  off: 'Move dragged link lines freely',
});

const tipFrom = (tips) => (option) => {
  const tip = tips[option.id];
  if (!tip) throw new RangeError(`No tip for "${option.id}"`);
  return tip;
};

const field = ({ label, control, controlId = null, className = null }) =>
  html(
    'div',
    { class: className ? `field ${className}` : 'field' },
    controlId
      ? html('label', { class: 'field-label', for: controlId }, label)
      : html('span', { class: 'field-label' }, label),
    html('div', { class: 'field-control' }, control),
  );

export const createSettingsDialog = ({ actions }) => {
  let wantsOpen = false;
  const focusReturn = createFocusReturn();

  const fontSelect = html(
    'select',
    {
      class: 'select settings-font-select',
      id: FONT_SELECT_ID,
      'data-tip': 'Typeface for the whole app',
      onChange: (event) => actions.updateSettings({ fontFamily: event.target.value }),
    },
    FONT_FAMILIES.map((family) =>
      html(
        'option',
        { value: family.id, style: { 'font-family': family.stack } },
        family.label,
      ),
    ),
  );
  const sizes = createSegmented({
    name: 'settings-size',
    label: 'Text size',
    options: FONT_SIZES,
    onSelect: (fontSize) => actions.updateSettings({ fontSize }),
    tipFor: tipFrom(SIZE_TIPS),
  });
  const themes = createSegmented({
    name: 'settings-theme',
    label: 'Appearance',
    options: THEMES,
    onSelect: (theme) => actions.updateSettings({ theme }),
    tipFor: tipFrom(THEME_TIPS),
  });

  const panelPositions = createSegmented({
    name: 'settings-panel-position',
    label: 'Task editor panel',
    options: PANEL_POSITIONS,
    onSelect: (panelPosition) => actions.updateSettings({ panelPosition }),
    tipFor: tipFrom(PANEL_TIPS),
  });

  const weekends = createSegmented({
    name: 'settings-weekends',
    label: 'Weekends in this plan',
    options: WEEKEND_OPTIONS,
    onSelect: (choice) => {
      const skip = choice === SKIP_WEEKENDS;
      actions.edit(skip ? 'Skip weekends' : 'Count weekends', (chart) => setSkipWeekends(chart, skip));
    },
    tipFor: tipFrom(WEEKEND_TIPS),
  });

  const gridlines = createSegmented({
    name: 'settings-gridlines',
    label: 'Gridlines',
    options: GRID_OPTIONS,
    onSelect: (choice) => actions.setShowGrid(choice === GRID_SHOWN),
    tipFor: tipFrom(GRID_TIPS),
  });

  const snapping = createSegmented({
    name: 'settings-snap-lines',
    label: 'Snap lines',
    options: SNAP_OPTIONS,
    onSelect: (snapLines) => actions.updateSettings({ snapLines }),
    tipFor: tipFrom(SNAP_TIPS),
  });

  const dialog = html('dialog', {
    class: 'dialog settings-dialog',
    'aria-labelledby': TITLE_ID,
    tabIndex: -1,
    onClose: () => {
      focusReturn.restore();
      if (wantsOpen) actions.closeSettings();
    },
  });
  dialog.addEventListener('click', backdropCloser(dialog, () => dialog.close()));

  mount(
    dialog,
    html(
      'div',
      { class: 'dialog-body settings-body controls-compact' },
      html(
        'div',
        { class: 'settings-header' },
        html('h2', { class: 'dialog-title', id: TITLE_ID }, 'Settings'),
        html(
          'button',
          {
            type: 'button',
            class: 'button button-ghost button-icon',
            'aria-label': 'Close',
            'data-tip': 'Close settings (Esc)',
            onClick: () => dialog.close(),
          },
          icon('close'),
        ),
      ),
      html(
        'div',
        { class: 'field-grid settings-grid' },
        field({ label: 'Font', control: fontSelect, controlId: FONT_SELECT_ID }),
        field({ label: 'Text size', control: sizes.element }),
        field({ label: 'Appearance', control: themes.element }),
        field({ label: 'Task editor panel', control: panelPositions.element, className: 'settings-panel-field' }),
        field({ label: 'Gridlines', control: gridlines.element }),
        field({ label: 'Snap lines', control: snapping.element }),
        field({ label: 'Weekends in this plan', control: weekends.element, className: 'settings-panel-field' }),
      ),
    ),
  );
  document.body.append(dialog);

  return {
    render(viewModel) {
      wantsOpen = viewModel.settingsOpen;
      fontSelect.value = viewModel.settings.fontFamily;
      fontSelect.style.setProperty('font-family', viewModel.metrics.fontStack);
      sizes.update(viewModel.settings.fontSize);
      themes.update(viewModel.settings.theme);
      panelPositions.update(viewModel.settings.panelPosition);
      gridlines.update(viewModel.showGrid ? GRID_SHOWN : GRID_OPTIONS[1].id);
      snapping.update(viewModel.settings.snapLines);
      weekends.update(viewModel.chart.skipWeekends ? SKIP_WEEKENDS : WEEKEND_OPTIONS[0].id);
      if (wantsOpen && !dialog.open) {
        focusReturn.remember();
        dialog.showModal();
        focusOpened(dialog);
      } else if (!wantsOpen && dialog.open) {
        dialog.close();
      }
    },
  };
};
