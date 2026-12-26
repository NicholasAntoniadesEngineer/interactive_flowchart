import { isPhoneShell } from '../app/shellClass.js';
import { projectPath } from '../persistence/projectCatalog.js';
import { STORE_KINDS } from '../persistence/projectStore.js';
import { createChartMenu } from './chartMenu.js';
import { html, mount } from './dom.js';
import { DOCUMENT_STATUS_LABELS, formatTimestamp } from './format.js';
import { icon } from './icons.js';
import { createAddButton, createModeBar, createTodayButton } from './shell/phoneBar.js';
import { withShortcut } from './shortcuts.js';
import { ZOOM_LEVELS } from './timeline/timeScale.js';
import { ZOOM_STEP } from './timeline/zoomMath.js';
import { createMenuItems, historyTip, setEnabled, whenEnabled } from './toolbarMenus.js';

const MENU_ID = 'toolbar-menu';
const CHART_MENU_ID = 'toolbar-chart-menu';
const PICKER_ID = 'toolbar-picker';
const LIBRARY_GROUPS = Object.freeze([
  { kind: 'repository', label: 'Repository' },
  { kind: 'local', label: 'This browser' },
]);

const TIPS = Object.freeze({
  picker: 'Switch to another chart',
  title: 'Switch charts, export or print',
  addTask: withShortcut('Add a task inside the selected task or group', 'addTask'),
  critical: 'Highlight the critical path: tasks that set the finish date',
  names: 'Show task names in the timeline',
  zoom: 'Show days, weeks or months',
  more: 'More actions',
});

const labelled = (iconName, label) => [
  icon(iconName),
  html('span', { class: 'toolbar-label' }, label),
];

const librarySignature = (library) =>
  JSON.stringify(library.map((entry) => [entry.key, entry.title, entry.kind, entry.hasDraft]));

const libraryOptions = (library) =>
  LIBRARY_GROUPS.map(({ kind, label }) => {
    const entries = library.filter((entry) => entry.kind === kind);
    if (entries.length === 0) return null;
    return html(
      'optgroup',
      { label },
      entries.map((entry) =>
        html(
          'option',
          { value: entry.key },
          entry.hasDraft && kind === 'repository' ? `${entry.title} (draft)` : entry.title,
        ),
      ),
    );
  });

const savedSuffix = (document) =>
  document.savedAt ? `, saved ${formatTimestamp(document.savedAt)}` : '';

const storePlace = (document) =>
  document.store === STORE_KINDS.cloud ? 'this web app' : projectPath(document.file);

const STATUS_TIPS = Object.freeze({
  repository: (document) => `Same as ${projectPath(document.file)} in the repository`,
  draft: (document) => `Edits kept in this browser${savedSuffix(document)}. Export to publish`,
  conflict: (document) => `${projectPath(document.file)} changed after this draft began`,
  local: (document) => `Kept only in this browser${savedSuffix(document)}`,
  saving: (document) => `Saving to ${storePlace(document)}`,
  saved: (document) =>
    `Saved to ${storePlace(document)}${document.savedAt ? ` at ${formatTimestamp(document.savedAt)}` : ''}`,
});

export const createToolbar = ({ host, actions, timeline, touch, getViewModel }) => {
  let shownLibrary = null;
  let phoneLayout = null;

  const menu = html('div', { id: MENU_ID, class: 'menu', popover: 'auto' });
  const popovers = [menu];
  const closeMenus = () => {
    for (const popover of popovers) {
      if (popover.matches(':popover-open')) popover.hidePopover();
    }
  };
  const menus = createMenuItems({ actions, timeline, touch, getViewModel, closeMenus });
  const chartMenu = createChartMenu({
    id: CHART_MENU_ID,
    open: (key) => {
      closeMenus();
      if (key !== getViewModel().document.key) actions.openDocument(key);
    },
    sections: menus.chartSections,
  });
  popovers.push(chartMenu.element);

  const picker = html('select', {
    id: PICKER_ID,
    class: 'select toolbar-picker',
    'data-tip': TIPS.picker,
    onChange: (event) => actions.openDocument(event.target.value),
  });
  const titleText = html('span', { class: 'toolbar-title-text' });
  const title = html(
    'button',
    {
      type: 'button',
      class: 'button button-ghost toolbar-title',
      'data-tip': TIPS.title,
      popoverTargetElement: chartMenu.element,
    },
    titleText,
    icon('disclosure'),
  );
  const statusLabel = html('span', { class: 'status-label' });
  const status = html(
    'span',
    { class: 'status-pill', role: 'status' },
    html('span', { class: 'status-dot', 'aria-hidden': 'true' }),
    statusLabel,
  );

  const addTask = html(
    'button',
    {
      type: 'button',
      class: 'button button-primary toolbar-add',
      'data-tip': TIPS.addTask,
      onClick: () => actions.addTask(),
    },
    labelled('plus', 'Add task'),
  );

  const zoomSelect = html(
    'select',
    {
      class: 'select toolbar-zoom toolbar-view',
      'aria-label': 'Time scale',
      'data-tip': TIPS.zoom,
      onChange: (changeEvent) => timeline.zoomTo(changeEvent.target.value),
    },
    ZOOM_LEVELS.map((level) => html('option', { value: level.id }, level.label)),
  );

  const zoomStep = (iconName, label, shortcutId, zoom) =>
    html(
      'button',
      {
        type: 'button',
        class: 'button button-ghost button-icon',
        'aria-label': label,
        'data-tip': withShortcut(label, shortcutId),
        onClick: zoom,
      },
      icon(iconName),
    );
  const zoomSteps = html(
    'div',
    { class: 'toolbar-zoom-steps toolbar-view', role: 'group', 'aria-label': 'Zoom' },
    zoomStep('zoomOut', 'Zoom out', 'zoomOut', () => timeline.zoomBoth(1 / ZOOM_STEP)),
    zoomStep('zoomIn', 'Zoom in', 'zoomIn', () => timeline.zoomBoth(ZOOM_STEP)),
  );

  const critical = html(
    'button',
    {
      type: 'button',
      class: 'button button-ghost toolbar-critical toolbar-view',
      'data-tip': TIPS.critical,
      'aria-pressed': 'false',
      onClick: menus.toggleCritical,
    },
    labelled('critical', 'Critical path'),
  );

  const names = html(
    'button',
    {
      type: 'button',
      class: 'button button-ghost toolbar-names toolbar-view',
      'data-tip': TIPS.names,
      'aria-pressed': 'false',
      onClick: menus.toggleNames,
    },
    labelled('names', 'Names'),
  );

  const historyButton = (iconName, verb, run) =>
    html(
      'button',
      {
        type: 'button',
        class: 'button button-ghost button-icon',
        'aria-label': verb,
        'aria-disabled': 'true',
        onClick: whenEnabled(run),
      },
      icon(iconName),
    );
  const undo = historyButton('undo', 'Undo', () => actions.undo());
  const redo = historyButton('redo', 'Redo', () => actions.redo());
  redo.classList.add('toolbar-redo');

  const more = html(
    'button',
    {
      type: 'button',
      class: 'button button-ghost button-icon toolbar-more',
      'aria-label': 'More',
      'data-tip': TIPS.more,
      popoverTargetElement: menu,
    },
    icon('more'),
  );

  const modeBar = createModeBar({ actions, touch });

  mount(
    host,
    html(
      'div',
      { class: 'toolbar-document' },
      html('label', { class: 'visually-hidden', for: PICKER_ID }, 'Chart'),
      picker,
      title,
      status,
    ),
    html(
      'div',
      { class: 'toolbar-actions' },
      createTodayButton({ timeline, getViewModel }),
      createAddButton({ actions, getViewModel }),
      addTask,
      zoomSteps,
      zoomSelect,
      critical,
      names,
      html('div', { class: 'toolbar-history', role: 'group', 'aria-label': 'History' }, undo, redo),
      more,
    ),
    html('div', { class: 'toolbar-mode' }, modeBar.elements),
    menu,
    chartMenu.element,
    menus.fileInput,
  );

  const renderLayout = (viewModel) => {
    const phone = isPhoneShell(viewModel.shellClass);
    if (phone === phoneLayout) return;
    phoneLayout = phone;
    closeMenus();
    mount(menu, phone ? menus.phoneMore() : menus.deskMore());
    chartMenu.clear();
  };

  const renderLibrary = (viewModel) => {
    const signature = librarySignature(viewModel.library);
    if (signature !== shownLibrary) {
      mount(picker, libraryOptions(viewModel.library));
      shownLibrary = signature;
    }
    picker.value = viewModel.document.key;
    titleText.textContent = viewModel.chart.title;
    if (phoneLayout) chartMenu.show(viewModel);
  };

  const renderStatus = ({ document }) => {
    const label = DOCUMENT_STATUS_LABELS[document.status];
    status.dataset.status = document.status;
    status.dataset.tip = STATUS_TIPS[document.status](document);
    status.setAttribute('aria-label', label);
    statusLabel.textContent = label;
  };

  const renderHistory = ({ history }) => {
    setEnabled(undo, history.undoLabel !== null);
    setEnabled(redo, history.redoLabel !== null);
    undo.dataset.tip = historyTip('Undo', history.undoLabel, 'undo');
    redo.dataset.tip = historyTip('Redo', history.redoLabel, 'redo');
  };

  return {
    render(viewModel) {
      renderLayout(viewModel);
      menus.render(viewModel);
      renderLibrary(viewModel);
      renderStatus(viewModel);
      renderHistory(viewModel);
      modeBar.render(viewModel);
      zoomSelect.value = viewModel.zoomId;
      critical.setAttribute('aria-pressed', String(viewModel.showCritical));
      names.setAttribute('aria-pressed', String(viewModel.showNames));
    },
  };
};
