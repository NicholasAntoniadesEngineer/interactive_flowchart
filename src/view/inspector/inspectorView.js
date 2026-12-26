import { selectionRow } from '../../app/selection.js';
import { isPhoneShell } from '../../app/shellClass.js';
import { html, mount } from '../dom.js';
import { isEditorOpen } from '../shell/shellState.js';
import { button, focusKeyOf } from './fields.js';
import { installGhostClickGuard } from './ghostClickGuard.js';
import { rowNeighbours } from './inspectorModel.js';
import { createInspectorSheet } from './inspectorSheet.js';
import { phasePanel } from './phaseInspector.js';
import { phoneRoot } from './phoneFrame.js';
import { projectPanel } from './projectInspector.js';
import { selectionPanel } from './selectionInspector.js';
import { taskPanel } from './taskInspector.js';

const PROJECT_KEY = 'project';
const SELECT_MODE = 'select';
const NAME_SELECTOR = '[name="name"]';
const SCROLLERS = Object.freeze(['.inspector-body', '.inspector-stack']);
const UNCHECKABLE_TYPES = new Set(['checkbox', 'radio']);
const SUMMARY_TIPS = Object.freeze({
  Task: 'Scheduled dates, length and slack',
  Group: 'Task count and scheduled dates',
  Selection: 'Overall span of the selected tasks',
  Project: 'Project dates, length and task count',
});
const KICKER_TIPS = Object.freeze({
  Task: 'Editing one task',
  Group: 'Editing one group',
  Selection: 'Editing every selected task',
  Project: 'Editing the chart',
});

const recordKeyOf = (viewModel) => {
  if (viewModel.selectedTasks.length > 0) {
    return `tasks:${viewModel.selectedTasks.map((task) => task.id).join(' ')}`;
  }
  if (viewModel.selectedTask) return `task:${viewModel.selectedTask.id}`;
  if (viewModel.selectedPhase) return `phase:${viewModel.selectedPhase.id}`;
  return PROJECT_KEY;
};

const panelFor = (viewModel, context) => {
  if (viewModel.selectedTasks.length > 0) return selectionPanel(viewModel.selectedTasks, viewModel, context);
  if (viewModel.selectedTask) return taskPanel(viewModel.selectedTask, viewModel, context);
  if (viewModel.selectedPhase) return phasePanel(viewModel.selectedPhase, viewModel, context);
  return projectPanel(viewModel, context);
};

const holdsValue = (element) => 'defaultValue' in element && !UNCHECKABLE_TYPES.has(element.type);

const captureFocus = (host) => {
  const active = document.activeElement;
  if (!active || active === host || !host.contains(active) || !active.name) return null;
  const selection =
    typeof active.selectionStart === 'number'
      ? [active.selectionStart, active.selectionEnd, active.selectionDirection]
      : null;
  const dirty = holdsValue(active) && active.value !== active.defaultValue;
  return {
    key: focusKeyOf(active),
    selection,
    draft: dirty ? { value: active.value, defaultValue: active.defaultValue } : null,
  };
};

const restoreFocus = (host, memory, fallback) => {
  const target = memory
    ? [...host.querySelectorAll('[name]')].find((element) => focusKeyOf(element) === memory.key)
    : null;
  if (!target || target.disabled) {
    fallback?.focus({ preventScroll: true });
    return;
  }
  if (memory.draft && target.defaultValue === memory.draft.defaultValue) {
    target.value = memory.draft.value;
  }
  target.focus({ preventScroll: true });
  if (memory.selection && typeof target.selectionStart === 'number') {
    target.setSelectionRange(...memory.selection);
  }
};

const focusName = (host) => {
  const input = host.querySelector(NAME_SELECTOR);
  if (!input) throw new Error('The new task has no name field');
  input.focus({ preventScroll: true });
  input.setSelectionRange(0, input.value.length);
};

const captureScroll = (host) => SCROLLERS.map((selector) => host.querySelector(selector)?.scrollTop ?? 0);

const restoreScroll = (host, offsets) =>
  SCROLLERS.forEach((selector, index) => {
    const scroller = host.querySelector(selector);
    if (scroller) scroller.scrollTop = offsets[index];
  });

const closeButton = (context, name) =>
  button({
    name,
    ariaLabel: 'Close',
    tip: 'Close the task editor (Esc)',
    iconName: 'close',
    tone: 'ghost',
    onClick: () => context.actions.clearSelection(),
  });

const header = (panel, context, closable) => {
  const error = panel.titleName ? context.errorFor(panel.titleName) : null;
  if (error) panel.title.setAttribute('aria-invalid', 'true');
  return html(
    'header',
    { className: 'inspector-header' },
    html(
      'div',
      { className: 'inspector-heading' },
      html(
        'p',
        { className: 'inspector-kicker' },
        panel.color
          ? html('span', {
              className: 'inspector-swatch',
              style: { '--swatch-color': panel.color },
              'data-tip': 'Group colour',
            })
          : null,
        html('span', { 'data-tip': KICKER_TIPS[panel.kicker] }, panel.kicker),
      ),
      closable ? closeButton(context, 'close-inspector') : null,
    ),
    panel.title,
    error ? html('p', { className: 'field-error', role: 'alert' }, error) : null,
    html('p', { className: 'inspector-summary', 'data-tip': SUMMARY_TIPS[panel.kicker] }, panel.summary),
  );
};

const dockRoot = (panel, context, closable) =>
  html(
    'div',
    { className: 'inspector-panel controls-compact', tabIndex: -1 },
    html(
      'div',
      { className: 'inspector-frame' },
      header(panel, context, closable),
      html('div', { className: 'inspector-body' }, panel.sections),
      html(
        'footer',
        { className: 'inspector-footer' },
        panel.actions,
        closable
          ? html('span', { className: 'inspector-footer-close' }, closeButton(context, 'close-inspector-end'))
          : null,
      ),
    ),
  );

export const createInspector = ({ host, actions, touch }) => {
  if (!touch) throw new Error('The task editor needs the touch modes');
  let latest = null;
  let pending = 0;
  let recordKey = null;
  let phone = false;
  let errors = new Map();
  let kept = new Map();
  let committing = false;
  let seenRecentId = null;
  let chainTaskId = null;

  const closeEditor = () => {
    if (latest.chartDetailsOpen && recordKeyOf(latest) === PROJECT_KEY) actions.closeChartDetails();
    else actions.clearSelection();
  };

  const sheet = createInspectorSheet({ host, onDismiss: closeEditor });
  installGhostClickGuard(host);

  const whileCommitting = (work) => {
    committing = true;
    try {
      return work();
    } finally {
      committing = false;
    }
  };

  const refresh = () => {
    if (latest) whileCommitting(schedule);
  };

  const context = {
    actions,
    touch,
    get phone() {
      return phone;
    },
    edit: (label, transform) => whileCommitting(() => actions.edit(label, transform)),
    errorFor: (name) => errors.get(name) ?? null,
    keep: (name, value) => kept.set(name, value),
    kept: (name) => kept.get(name) ?? null,
    fail: (name, message) => {
      errors.set(name, message);
      refresh();
    },
    pass: (name) => {
      if (errors.delete(name)) refresh();
    },
    chained: (taskId) => chainTaskId === taskId,
    chain: (taskId) => {
      if (!errors.has('name')) actions.addTask({ afterTaskId: taskId, select: true });
    },
  };

  const rootFor = (panel, nextKey) => {
    if (!phone) return dockRoot(panel, context, nextKey !== PROJECT_KEY);
    return phoneRoot(panel, context, {
      grabber: sheet.grabber(),
      neighbours: rowNeighbours(latest.rows, selectionRow(latest.selection)),
      actions,
      onClose: closeEditor,
    });
  };

  const rebuild = ({ focusNew }) => {
    if (pending !== 0) clearTimeout(pending);
    pending = 0;
    const nextKey = recordKeyOf(latest);
    const nextPhone = isPhoneShell(latest.shellClass);
    const sameRecord = nextKey === recordKey && nextPhone === phone;
    const hadFocus = host.contains(document.activeElement);
    const memory = sameRecord ? captureFocus(host) : null;
    const scroll = sameRecord ? captureScroll(host) : SCROLLERS.map(() => 0);
    if (!sameRecord) {
      errors = new Map();
      kept = new Map();
      if (nextKey !== `task:${chainTaskId}`) chainTaskId = null;
    }
    if (!isEditorOpen(latest) || touch.mode().kind === SELECT_MODE) sheet.reset();
    recordKey = nextKey;
    phone = nextPhone;

    const root = rootFor(panelFor(latest, context), nextKey);
    mount(host, root);
    sheet.decorate(root);
    restoreScroll(host, scroll);
    if (focusNew) focusName(host);
    else if (hadFocus) restoreFocus(host, memory, host.querySelector('.inspector-panel'));
  };

  const schedule = () => {
    if (committing || host.contains(document.activeElement)) {
      if (pending === 0) pending = setTimeout(() => rebuild({ focusNew: false }));
      return;
    }
    rebuild({ focusNew: false });
  };

  const isNewTask = (viewModel) => {
    const fresh = viewModel.recentTaskId !== seenRecentId;
    seenRecentId = viewModel.recentTaskId;
    return (
      fresh &&
      viewModel.recentTaskId !== null &&
      isPhoneShell(viewModel.shellClass) &&
      viewModel.selectedTask?.id === viewModel.recentTaskId
    );
  };

  return {
    render(viewModel) {
      latest = viewModel;
      if (isNewTask(viewModel)) {
        chainTaskId = viewModel.recentTaskId;
        sheet.reset();
        rebuild({ focusNew: true });
        return;
      }
      schedule();
    },
  };
};
