import { collapsibleIds } from '../app/collapsible.js';
import { isPhoneShell } from '../app/shellClass.js';
import { html, mount } from './dom.js';
import { icon } from './icons.js';
import { createSegmented } from './segmented.js';
import { withShortcut } from './shortcuts.js';
import { ZOOM_LEVELS } from './timeline/timeScale.js';

const WIDE_SHELL = 'wide';

const CHART_ACCEPT = '.json,application/json,.csv,text/csv';
const DRAFT_STATUSES = Object.freeze(['draft', 'conflict']);

const TIPS = Object.freeze({
  critical: 'Highlight the critical path: tasks that set the finish date',
  names: 'Show task names in the timeline',
  newChart: 'Start an empty chart in this browser',
  duplicate: 'Copy this chart to a new local chart',
  import: 'Open a chart, or update this one, from a .json or .csv file',
  export: 'Download this chart as a .json file',
  exportCsv: 'Download a spreadsheet of this chart. Edits made in it can be imported back',
  print: 'Preview and print the chart',
  discard: 'Remove local edits and show the repository file',
  deleteChart: 'Remove this chart from this browser',
  addGroup: 'Add a group at the end of the chart',
  chartDetails: 'Edit the chart title, start date and weekends',
  settings: 'Change font, text size, appearance and panel position',
  fit: 'Fit the whole chart in the timeline',
  collapseAll: 'Collapse every group and every task with subtasks',
  expandAll: 'Expand every group and every task',
  selectTasks: 'Pick several tasks to edit or delete together',
});

export const zoomTip = (level) => `Show ${level.label.toLowerCase()}`;

export const historyTip = (verb, label, shortcutId) =>
  withShortcut(label ? `${verb} ${label.toLowerCase()}` : `Nothing to ${verb.toLowerCase()}`, shortcutId);

export const redoLabel = (label) => (label ? `Redo ${label.toLowerCase()}` : 'Redo');

export const setEnabled = (button, enabled) => {
  button.setAttribute('aria-disabled', String(!enabled));
};

export const whenEnabled = (run) => (event) => {
  if (event.currentTarget.getAttribute('aria-disabled') !== 'true') run();
};

export const createMenuItems = ({ actions, timeline, touch, getViewModel, closeMenus }) => {
  const fromMenu = (run) => () => {
    closeMenus();
    run();
  };

  const menuItem = (iconName, label, tip, run, extra = {}) =>
    html(
      'button',
      { type: 'button', class: 'menu-item', 'data-tip': tip, onClick: fromMenu(run), ...extra },
      icon(iconName),
      html('span', { class: 'menu-label' }, label),
    );

  const fileInput = html('input', {
    type: 'file',
    accept: CHART_ACCEPT,
    multiple: true,
    hidden: true,
    onChange: (event) => {
      const files = [...event.target.files];
      event.target.value = '';
      if (files.length > 0) actions.importFiles(files);
    },
  });

  const toggleCritical = () => actions.setShowCritical(!getViewModel().showCritical);
  const toggleNames = () => actions.setShowNames(!getViewModel().showNames);
  const zoom = createSegmented({
    name: 'menu-zoom',
    label: 'Zoom',
    options: ZOOM_LEVELS,
    onSelect: (zoomId) => {
      if (isPhoneShell(getViewModel().shellClass)) closeMenus();
      timeline.zoomTo(zoomId);
    },
    tipFor: zoomTip,
  });
  const redoText = html('span', { class: 'menu-label' }, 'Redo');

  const items = {
    zoom: zoom.element,
    critical: menuItem('critical', 'Critical path', TIPS.critical, toggleCritical, { 'aria-pressed': 'false' }),
    names: menuItem('names', 'Names', TIPS.names, toggleNames, { 'aria-pressed': 'false' }),
    chartDetails: menuItem(
      'zoom',
      'Chart details',
      TIPS.chartDetails,
      () => (getViewModel().chartDetailsOpen ? actions.closeChartDetails() : actions.openChartDetails()),
      { 'aria-pressed': 'false' },
    ),
    newChart: menuItem('newChart', 'New chart', TIPS.newChart, () => actions.createChart()),
    duplicate: menuItem('duplicate', 'Duplicate', TIPS.duplicate, () => actions.duplicateChart()),
    importChart: menuItem('import', 'Import', TIPS.import, () => fileInput.click()),
    exportChart: menuItem('export', 'Export JSON', TIPS.export, () => actions.exportChart()),
    exportCsv: menuItem('export', 'Export CSV', TIPS.exportCsv, () => actions.exportCsv()),
    print: menuItem('print', 'Print', TIPS.print, () => actions.printChart()),
    discard: menuItem('revert', 'Discard draft', TIPS.discard, () => actions.discardDraft()),
    deleteChart: menuItem('trash', 'Delete chart', TIPS.deleteChart, () => actions.deleteLocalChart(), {
      class: 'menu-item menu-item-danger',
    }),
    addGroup: menuItem('group', 'Add group', TIPS.addGroup, () => actions.addPhase()),
    settings: menuItem('settings', 'Settings', TIPS.settings, () => actions.openSettings()),
    fit: menuItem('fit', 'Fit', TIPS.fit, () => timeline.fitToWidth()),
    collapseAll: menuItem('collapseAll', 'Collapse all', TIPS.collapseAll, () =>
      actions.setCollapsed(collapsibleIds(getViewModel().chart)),
    ),
    expandAll: menuItem('expandAll', 'Expand all', TIPS.expandAll, () => actions.setCollapsed([])),
    redo: html(
      'button',
      {
        type: 'button',
        class: 'menu-item',
        'aria-disabled': 'true',
        onClick: whenEnabled(fromMenu(() => actions.redo())),
      },
      icon('redo'),
      redoText,
    ),
    selectTasks: menuItem('selectTasks', 'Select tasks', TIPS.selectTasks, () => touch.startSelect()),
  };
  const deleteSection = html('div', { class: 'menu-section' });
  const section = (...children) => html('div', { class: 'menu-section' }, children);
  const columnSection = (...children) => html('div', { class: 'menu-section menu-section--column' }, children);
  const zoomRow = () => html('div', { class: 'menu-row' }, items.zoom);

  return {
    fileInput,
    toggleCritical,
    toggleNames,
    deskMore: () => [
      html('div', { class: 'menu-section menu-view' }, zoomRow(), items.critical, items.names),
      section(
        items.newChart,
        items.duplicate,
        items.importChart,
        items.exportChart,
        items.exportCsv,
        items.print,
        items.discard,
        items.deleteChart,
      ),
      section(items.chartDetails, items.addGroup, items.settings),
    ],
    phoneMore: () => [
      section(zoomRow(), items.fit, items.critical, items.names, items.collapseAll, items.expandAll),
      columnSection(items.redo, items.selectTasks, items.addGroup),
      section(items.settings),
    ],
    chartSections: () => [
      section(items.chartDetails),
      columnSection(
        items.newChart,
        items.duplicate,
        items.importChart,
        items.exportChart,
        items.exportCsv,
        items.print,
        items.discard,
      ),
      mount(deleteSection, items.deleteChart),
    ],
    render(viewModel) {
      const { history, document } = viewModel;
      zoom.update(viewModel.zoomId);
      items.critical.setAttribute('aria-pressed', String(viewModel.showCritical));
      items.names.setAttribute('aria-pressed', String(viewModel.showNames));
      items.chartDetails.setAttribute('aria-pressed', String(viewModel.chartDetailsOpen));
      items.chartDetails.hidden = viewModel.shellClass === WIDE_SHELL;
      items.discard.hidden = !DRAFT_STATUSES.includes(document.status);
      items.deleteChart.hidden = document.kind !== 'local';
      deleteSection.hidden = items.deleteChart.hidden;
      setEnabled(items.redo, history.redoLabel !== null);
      items.redo.dataset.tip = historyTip('Redo', history.redoLabel, 'redo');
      redoText.textContent = redoLabel(history.redoLabel);
    },
  };
};
