import { html, mount } from './dom.js';
import { DOCUMENT_STATUS_LABELS, formatSavedTime } from './format.js';
import { icon } from './icons.js';

const STATUS_SEPARATOR = ' · ';
const LIBRARY_GROUPS = Object.freeze([
  { kind: 'repository', label: 'Repository' },
  { kind: 'local', label: 'This browser' },
]);

const SAVED_STATUS = 'saved';

export const chartStatusText = (document, now = new Date()) => {
  const label = DOCUMENT_STATUS_LABELS[document.status];
  if (!document.savedAt) return label;
  const time = formatSavedTime(document.savedAt, now);
  return document.status === SAVED_STATUS
    ? `${label}${STATUS_SEPARATOR}${time}`
    : `${label}${STATUS_SEPARATOR}saved ${time}`;
};

export const libraryGroups = (library) =>
  LIBRARY_GROUPS.map(({ kind, label }) => ({
    label,
    entries: library
      .filter((entry) => entry.kind === kind)
      .map((entry) => ({ ...entry, draft: entry.hasDraft && kind === 'repository' })),
  })).filter((group) => group.entries.length > 0);

const chartItem = (entry, currentKey, open) =>
  html(
    'button',
    {
      type: 'button',
      class: 'menu-item menu-chart-item',
      'aria-current': entry.key === currentKey ? 'true' : null,
      'data-tip': entry.key === currentKey ? 'The chart shown now' : `Open ${entry.title}`,
      onClick: () => open(entry.key),
    },
    entry.key === currentKey ? icon('check') : html('span', { class: 'menu-check', 'aria-hidden': 'true' }),
    html('span', { class: 'menu-label' }, entry.title),
    entry.draft ? html('span', { class: 'menu-tag' }, 'Draft') : null,
  );

export const createChartMenu = ({ id, open, sections }) => {
  const statusText = html('span', { class: 'menu-status-text' });
  const status = html(
    'div',
    { class: 'menu-status', role: 'status' },
    html('span', { class: 'status-dot', 'aria-hidden': 'true' }),
    statusText,
  );
  const element = html('div', { id, class: 'menu chart-menu', popover: 'auto' });
  let shown = null;

  return {
    element,
    show(viewModel) {
      status.dataset.status = viewModel.document.status;
      statusText.textContent = chartStatusText(viewModel.document);
      const signature = JSON.stringify([viewModel.document.key, viewModel.library]);
      if (signature === shown) return;
      shown = signature;
      mount(
        element,
        status,
        libraryGroups(viewModel.library).map((group) =>
          html(
            'div',
            { class: 'menu-section' },
            html('div', { class: 'menu-heading', 'aria-hidden': 'true' }, group.label),
            group.entries.map((entry) => chartItem(entry, viewModel.document.key, open)),
          ),
        ),
        sections(),
      );
    },
    clear() {
      shown = null;
      mount(element);
    },
  };
};
