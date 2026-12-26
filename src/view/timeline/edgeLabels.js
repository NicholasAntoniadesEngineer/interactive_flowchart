import { html } from '../dom.js';
import { icon } from '../icons.js';
import { taskGeometry } from './barGeometry.js';
import { barHandle } from './taskBars.js';

export const EDGE_TRAIL = 'trail';
export const EDGE_LEAD = 'lead';
export const EDGE_START = 'start-edge';
export const EDGE_END = 'end-edge';
export const EDGE_HIDDEN = 'hidden';

export const READABLE_TARGETS = 2;

const TIPS = Object.freeze({
  [EDGE_TRAIL]: 'Select this task',
  [EDGE_LEAD]: 'Select this task',
  [EDGE_START]: 'Scroll back to this task and select it',
  [EDGE_END]: 'Scroll ahead to this task and select it',
  [EDGE_HIDDEN]: 'Select this task',
});

const PINNED = new Set([EDGE_START, EDGE_END]);

const CAP_PROPERTY = '--timeline-label-cap';
const CHEVRON_SELECTOR = '.timeline-label-chevron .icon';

const pixels = (value) => `${value}px`;

const placed = (placement, cap = null) => Object.freeze({ placement, cap });

export const isPinnedPlacement = (placement) => PINNED.has(placement);

export const labelOffset = ({ geometry, sizes, handle }) => {
  const trail = geometry.right + sizes.labelGap;
  return handle ? Math.max(trail, handle.x + handle.width) : trail;
};

export const labelLeadEnd = ({ geometry, sizes }) => geometry.left - sizes.dependencyStub;

export const edgeLabelLayout = ({ offset, leadEnd, barStart, widths, room, edited, visibleStart, visibleEnd }) => {
  if (offset < visibleStart) return placed(EDGE_START);
  const trail = visibleEnd - offset;
  if (trail >= widths.trail) return placed(EDGE_TRAIL);
  if (barStart >= visibleEnd) return placed(EDGE_END);
  const lead = leadEnd - visibleStart;
  if (lead >= widths.chip) return placed(EDGE_LEAD);
  const best = trail >= lead ? placed(EDGE_TRAIL, trail) : placed(EDGE_LEAD, lead);
  if (best.cap >= room * READABLE_TARGETS) return best;
  return placed(edited ? EDGE_HIDDEN : EDGE_END);
};

const labelClasses = ({ selected, summary, muted }) =>
  [
    'timeline-label',
    selected && 'timeline-label--selected',
    summary && 'timeline-label--summary',
    muted && 'timeline-label--muted',
  ]
    .filter(Boolean)
    .join(' ');

const labelEntry = ({ row, viewModel, sizes, layout, muted, onTap }) => {
  const { task } = row;
  const span = viewModel.schedule.tasks.get(task.id);
  const selected = viewModel.selectedTaskIds.has(task.id);
  const geometry = taskGeometry({ task, span, row, scale: viewModel.scale, sizes });
  const handle = barHandle({ geometry, span, row, sizes, layout, selected });
  const offset = labelOffset({ geometry, sizes, handle });
  const leadEnd = labelLeadEnd({ geometry, sizes });
  const name = html('span', { class: 'timeline-label-name' }, task.name);
  const button = html(
    'button',
    {
      type: 'button',
      class: labelClasses({ selected, summary: span.summary, muted: muted(task.id) }),
      tabIndex: -1,
      'aria-hidden': 'true',
      'data-tip': TIPS[EDGE_TRAIL],
      dataset: { labelTask: task.id, placement: EDGE_TRAIL },
      onClick: (clickEvent) => onTap(task.id, isPinnedPlacement(clickEvent.currentTarget.dataset.placement)),
    },
    html('span', { class: 'timeline-label-chevron timeline-label-chevron--start' }, icon('chevronLeft')),
    name,
    html('span', { class: 'timeline-label-chevron timeline-label-chevron--end' }, icon('chevronRight')),
  );
  const element = html(
    'div',
    {
      class: 'timeline-label-row',
      style: {
        top: pixels(row.top),
        height: pixels(row.height),
        '--timeline-label-offset': pixels(offset),
        '--timeline-label-lead': pixels(leadEnd),
      },
    },
    button,
  );
  return {
    element,
    button,
    name,
    offset,
    leadEnd,
    edited: viewModel.selectedTask?.id === task.id,
    barStart: geometry.left,
    top: row.top,
    bottom: row.top + row.height,
    widths: null,
    cap: null,
  };
};

const lengthSum = (values) => {
  const sum = values.reduce((total, value) => total + Number.parseFloat(value), 0);
  if (!Number.isFinite(sum)) throw new Error(`Label chrome "${values.join(' ')}" is not a length`);
  return sum;
};

const labelChrome = (button) => {
  const style = getComputedStyle(button);
  const chevron = getComputedStyle(button.querySelector(CHEVRON_SELECTOR)).inlineSize;
  return {
    trail: lengthSum([style.paddingInlineStart, style.paddingInlineEnd]),
    chevron: lengthSum([style.columnGap, chevron]),
  };
};

const applyCap = (entry, cap) => {
  const whole = cap === null ? null : Math.floor(cap);
  if (entry.cap === whole) return;
  entry.cap = whole;
  if (whole === null) entry.button.style.removeProperty(CAP_PROPERTY);
  else entry.button.style.setProperty(CAP_PROPERTY, pixels(whole));
};

const applyPlacement = (entry, placement) => {
  if (entry.button.dataset.placement === placement) return;
  entry.button.dataset.placement = placement;
  entry.button.dataset.tip = TIPS[placement];
};

export const createEdgeLabels = () => {
  let entries = [];
  let room = 0;
  let chrome = null;

  const measure = (entry) => {
    chrome ??= labelChrome(entry.button);
    const trail = entry.name.scrollWidth + chrome.trail;
    entry.widths = { trail, chip: trail + chrome.chevron };
  };

  return Object.freeze({
    render({ viewModel, sizes, layout, muted, onTap }) {
      room = layout.touchTarget;
      chrome = null;
      entries = viewModel.rows
        .filter((row) => row.kind === 'task')
        .map((row) => labelEntry({ row, viewModel, sizes, layout, muted, onTap }));
      return html('div', { class: 'timeline-labels' }, entries.map((entry) => entry.element));
    },
    place({ visibleStart, visibleEnd, visibleTop, visibleBottom }) {
      const shown = entries.filter((entry) => entry.bottom >= visibleTop && entry.top <= visibleBottom);
      for (const entry of shown) if (entry.widths === null) measure(entry);
      for (const entry of shown) {
        const { offset, leadEnd, barStart, widths, edited } = entry;
        const layout = edgeLabelLayout({ offset, leadEnd, barStart, widths, room, edited, visibleStart, visibleEnd });
        applyCap(entry, layout.cap);
        applyPlacement(entry, layout.placement);
      }
    },
  });
};
