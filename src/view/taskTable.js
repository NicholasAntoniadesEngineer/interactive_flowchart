import { findTask } from '../domain/chart.js';
import { arrangePhase, updatePhase, updateTask } from '../domain/chartEdits.js';
import { CARD_LAYOUT, createListDescriber, listLayoutOf, pickStateOf } from './listRowModel.js';
import { buildListRow } from './listRows.js';
import { createListSections } from './listSections.js';
import { installLongPress } from './longPress.js';
import { installPressGuard } from './pressGuard.js';
import { reconcileChildren } from './reconcile.js';
import { installRowDrag } from './rowDrag.js';
import { withShortcut } from './shortcuts.js';
import { boardFlag } from './shell/boardFlags.js';
import { createTableHeader } from './tableHeader.js';
import { createTableSplitter } from './tableSplitter.js';
import { buildTableRow, describeRow, rowKey } from './tableRows.js';
import { createChangeReporter, statusToggle } from './taskMenu.js';
import { revealScrollTop } from './timeline/rowLayout.js';

const PRIMARY_BUTTON = 0;
const RECENT_ATTRIBUTE = 'data-recent';
const RENAME_LABELS = Object.freeze({ task: 'Rename task', phase: 'Rename group' });
const CONTROL_SELECTOR = 'button, input, [role="separator"]';
const ROW_SELECTOR = '[data-row-key]';
const NAME_SELECTOR = '.row-name';
const BOARD_SELECTOR = '.board';
const REVEAL_FLAG = '--board-reveal';
const SHELL_REVEAL = 'selection';
const MOUSE_POINTER = 'mouse';
const BROWSE = 'browse';
const TASK_ROW_SELECTOR = '[data-row-key^="task:"]';
const DOUBLE_TAP_INTERVAL = 350;
const DELETE_TIPS = Object.freeze({
  row: 'Delete this task and its subtasks',
  one: withShortcut('Delete this task and its subtasks', 'deleteSelection'),
  many: withShortcut('Delete the selected tasks and their subtasks', 'deleteSelection'),
});
const DELETE_LABELS = Object.freeze({ one: 'Delete task', many: 'Delete selected tasks' });

const pixels = (value) => `${value}px`;

const selectedKeysOf = (viewModel) => {
  const { selection } = viewModel;
  if (selection?.kind === 'phase') return new Set([`phase:${selection.id}`]);
  return new Set([...viewModel.selectedTaskIds].map((taskId) => `task:${taskId}`));
};

const anchorKeyOf = (selection) => {
  if (selection?.kind === 'phase') return `phase:${selection.id}`;
  if (selection?.kind === 'tasks') return `task:${selection.anchorId}`;
  return null;
};

const isControl = (target) => target instanceof Element && target.closest(CONTROL_SELECTOR) !== null;

const rowKeyAt = (target) =>
  target instanceof Element ? (target.closest(ROW_SELECTOR)?.dataset.rowKey ?? null) : null;

const AUTO_LENGTH = 'auto';

const lengthOf = (value) => (value === AUTO_LENGTH ? 0 : parseFloat(value));

const isPartOfMultiSelection = (row, viewModel) =>
  row?.kind === 'task' && viewModel.selectedTaskIds.size > 1 && viewModel.selectedTaskIds.has(row.id);

const isName = (target) => target instanceof Element && target.closest(NAME_SELECTOR) !== null;

export const createTaskTable = ({ headerHost, bodyHost, actions, touch, feedback }) => {
  if (!touch || !feedback) throw new TypeError('createTaskTable needs touch and feedback');
  let rendered = new Map();
  let editing = null;
  let lastViewModel = null;
  let revealedKey = null;
  let revealedTop = null;
  let shownRecentId = null;
  let pressedKey = null;
  let pointerType = MOUSE_POINTER;
  let lastTap = null;

  const header = createTableHeader({ host: headerHost, actions, touch });
  const sections = createListSections(bodyHost);
  const report = createChangeReporter({ getViewModel: () => lastViewModel, feedback });
  bodyHost.setAttribute('role', 'treegrid');
  bodyHost.setAttribute('aria-label', 'Tasks');
  bodyHost.setAttribute('aria-multiselectable', 'true');

  const splitter = createTableSplitter({
    board: bodyHost.parentElement,
    measure: () => headerHost.getBoundingClientRect().width,
    actions,
  });

  const rerender = () => {
    if (lastViewModel) render(lastViewModel);
  };

  const focusRow = (key) => {
    rendered.get(key)?.element.focus({ preventScroll: true });
  };

  const nameInput = () => rendered.get(editing?.key)?.element.querySelector('.row-name-input');

  const startRename = (row) => {
    const name = row.kind === 'task' ? row.task.name : row.phase.name;
    editing = { key: rowKey(row), kind: row.kind, id: row.id, original: name, draft: name };
    rerender();
    const input = nameInput();
    input?.focus();
    input?.select();
  };

  const finishRename = (commit, refocus) => {
    if (!editing) return;
    const { key, kind, id, original, draft } = editing;
    const name = draft.trim();
    if (commit && name === '') {
      nameInput()?.setAttribute('aria-invalid', 'true');
      return;
    }
    editing = null;
    if (commit && name !== original) {
      actions.edit(RENAME_LABELS[kind], (chart) =>
        kind === 'task' ? updateTask(chart, id, { name }) : updatePhase(chart, id, { name }),
      );
    } else {
      rerender();
    }
    if (refocus) focusRow(key);
  };

  const select = (row, event = null) => {
    if (row.kind === 'phase') {
      if (touch.mode().kind === BROWSE) actions.selectPhase(row.id);
      return;
    }
    if (touch.pick(row.id)) return;
    actions.selectTask(row.id, {
      extend: Boolean(event && (event.metaKey || event.ctrlKey)),
      range: Boolean(event?.shiftKey),
    });
  };

  const parentSelect = (row) => {
    if (row.task.parentId) actions.selectTask(row.task.parentId);
    else actions.selectPhase(row.phase.id);
  };

  const onRowKeydown = (builtRow) => (event) => {
    if (event.target !== event.currentTarget) return;
    const row = rendered.get(rowKey(builtRow))?.row ?? builtRow;
    const expandable = row.hasChildren;
    if (event.key === 'Enter') {
      event.preventDefault();
      startRename(row);
    } else if (event.key === ' ') {
      event.preventDefault();
      select(row, event);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (expandable && !row.collapsed) actions.toggleCollapsed(row.id);
      else if (row.kind === 'task') parentSelect(row);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (expandable && row.collapsed) actions.toggleCollapsed(row.id);
    }
  };

  const toggleStatus = (row) => {
    const task = findTask(lastViewModel.chart, row.id);
    const toggle = statusToggle(task);
    report(
      () => actions.edit(toggle.label, (chart) => updateTask(chart, task.id, { status: toggle.status })),
      `Marked ${task.name} ${toggle.outcome}`,
    );
  };

  const deleteTaskRow = (row) => {
    const selected = lastViewModel.selectedTaskIds;
    if (selected.has(row.id) && selected.size > 1) actions.deleteTasks([...selected]);
    else actions.deleteTask(row.id);
  };

  const handlers = {
    actions,
    current: (row) => rendered.get(rowKey(row))?.row ?? row,
    deleteTaskRow,
    toggleStatus,
    startRename,
    finishRename,
    onRowKeydown,
    editing: () => editing,
    updateDraft: (value) => {
      editing.draft = value;
    },
  };

  const isDoubleTap = (key, event) => {
    const previous = lastTap;
    lastTap = { key, time: event.timeStamp };
    if (previous?.key !== key || event.timeStamp - previous.time > DOUBLE_TAP_INTERVAL) return false;
    lastTap = null;
    return true;
  };

  installRowDrag({
    host: bodyHost,
    board: bodyHost.closest(BOARD_SELECTOR),
    canStart: (event) =>
      lastViewModel !== null &&
      listLayoutOf(lastViewModel.shellClass) === null &&
      touch.mode().kind === BROWSE &&
      editing === null &&
      !isControl(event.target) &&
      !isPartOfMultiSelection(rendered.get(rowKeyAt(event.target))?.row, lastViewModel),
    itemAt: (target) => {
      const entry = rendered.get(rowKeyAt(target));
      return entry ? { kind: entry.row.kind, id: entry.row.id } : null;
    },
    rowElementOf: (kind, id) => rendered.get(`${kind}:${id}`)?.element ?? null,
    getViewModel: () => lastViewModel,
    onDrop: ({ kind, id, target }) => {
      if (kind === 'phase') {
        actions.edit('Move group', (chart) => arrangePhase(chart, id, target));
        actions.selectPhase(id);
        return;
      }
      actions.placeTask(id, target);
      actions.selectTask(id);
    },
  });

  bodyHost.addEventListener('pointerdown', (event) => {
    pointerType = event.pointerType;
    pressedKey = event.button === PRIMARY_BUTTON && !isControl(event.target) ? rowKeyAt(event.target) : null;
  });
  bodyHost.addEventListener('pointercancel', () => {
    pressedKey = null;
    lastTap = null;
  });
  bodyHost.addEventListener('pointerup', (event) => {
    const key = rowKeyAt(event.target);
    const matches = pressedKey !== null && key === pressedKey && !isControl(event.target);
    pressedKey = null;
    const entry = matches ? rendered.get(key) : null;
    if (!entry) return;
    select(entry.row, event);
    if (event.pointerType === MOUSE_POINTER || listLayoutOf(lastViewModel.shellClass)) return;
    if (isDoubleTap(key, event)) startRename(entry.row);
  });
  installPressGuard(bodyHost);
  bodyHost.addEventListener('dblclick', (event) => {
    if (pointerType !== MOUSE_POINTER || !isName(event.target) || isControl(event.target)) return;
    const entry = rendered.get(rowKeyAt(event.target));
    if (entry) startRename(entry.row);
  });

  installLongPress({
    host: bodyHost,
    selector: TASK_ROW_SELECTOR,
    enabled: () =>
      lastViewModel !== null && listLayoutOf(lastViewModel.shellClass) !== null && touch.mode().kind === BROWSE,
    onHold: ({ element, x, y }) => {
      const entry = rendered.get(element.dataset.rowKey);
      if (entry) touch.menu({ taskId: entry.row.id, anchor: element, x, y });
    },
  });

  const revealRow = (key) => {
    const board = bodyHost.closest(BOARD_SELECTOR);
    const row = rendered.get(key)?.row;
    if (!board || !row || boardFlag(board, REVEAL_FLAG) === SHELL_REVEAL) return;
    const target = revealScrollTop({
      row,
      scrollTop: board.scrollTop,
      viewportHeight: board.clientHeight,
      headerHeight: lastViewModel.metrics.headerHeight,
      paddingEnd: lengthOf(getComputedStyle(board).scrollPaddingBlockEnd),
    });
    if (target !== board.scrollTop) board.scrollTop = target;
  };

  const revealSoon = (key) => requestAnimationFrame(() => revealRow(key));

  const flashRow = (element) => {
    element.setAttribute(RECENT_ATTRIBUTE, '');
    element.addEventListener('animationend', () => element.removeAttribute(RECENT_ATTRIBUTE), {
      once: true,
    });
  };

  const updateSelectionState = (viewModel, next) => {
    const selectedKeys = selectedKeysOf(viewModel);
    const anchorKey = anchorKeyOf(viewModel.selection);
    const tabStopKey = next.has(anchorKey) ? anchorKey : next.keys().next().value;
    const many = viewModel.selectedTaskIds.size > 1;
    const deleteTip = many ? DELETE_TIPS.many : DELETE_TIPS.one;
    for (const [key, { element }] of next) {
      const selected = selectedKeys.has(key);
      element.setAttribute('aria-selected', String(selected));
      element.tabIndex = key === tabStopKey ? 0 : -1;
      const deleteButton = element.querySelector('.row-delete-task');
      if (!deleteButton) continue;
      deleteButton.dataset.tip = selected ? deleteTip : DELETE_TIPS.row;
      deleteButton.setAttribute('aria-label', selected && many ? DELETE_LABELS.many : DELETE_LABELS.one);
    }
    return anchorKey;
  };

  const rowBuilder = (viewModel, layout) => {
    if (layout === null) {
      return {
        describe: (row) => describeRow(row, viewModel),
        build: buildTableRow,
      };
    }
    const describeList = createListDescriber(viewModel, layout);
    const mode = touch.mode();
    const isLinkTarget = (taskId) => touch.isLinkTarget(taskId);
    return {
      describe: (row) => describeList(row, pickStateOf(row, mode, isLinkTarget)),
      build: buildListRow,
    };
  };

  const render = (viewModel) => {
    lastViewModel = viewModel;
    const layout = listLayoutOf(viewModel.shellClass);
    header.render(viewModel, layout);
    const active = document.activeElement;
    const focusInTable = bodyHost.contains(active) && active !== bodyHost;
    const builder = rowBuilder(viewModel, layout);
    const next = new Map();
    for (const row of viewModel.rows) {
      const key = rowKey(row);
      const details = builder.describe(row);
      const signature = JSON.stringify([layout, row.top, row.height, details, editing?.key === key]);
      const existing = rendered.get(key);
      next.set(
        key,
        existing?.signature === signature
          ? { ...existing, row }
          : { element: builder.build(row, details, handlers), signature, row },
      );
    }
    rendered = next;
    if (editing && !next.has(editing.key)) editing = null;

    const anchorKey = updateSelectionState(viewModel, next);
    if (layout === CARD_LAYOUT) {
      sections.mount(viewModel.rows, (row) => next.get(rowKey(row)).element);
    } else {
      sections.clear();
      reconcileChildren(
        bodyHost,
        [...next.values()].map((entry) => entry.element),
      );
    }
    const last = viewModel.rows.at(-1);
    bodyHost.style.height = pixels((last ? last.top + last.height : 0) + viewModel.emptyRows * viewModel.metrics.rowHeight);
    splitter.render(viewModel);

    const anchor = next.get(anchorKey);
    if (focusInTable && anchor && !editing && document.activeElement !== anchor.element) {
      focusRow(anchorKey);
    }
    const anchorTop = anchor?.row.top ?? null;
    if (anchorKey !== revealedKey || anchorTop !== revealedTop) {
      revealedKey = anchorKey;
      revealedTop = anchorTop;
      if (anchor) revealSoon(anchorKey);
    }
    if (viewModel.recentTaskId !== shownRecentId) {
      shownRecentId = viewModel.recentTaskId;
      const recent = next.get(`task:${shownRecentId}`);
      if (recent) {
        flashRow(recent.element);
        revealSoon(`task:${shownRecentId}`);
      }
    }
  };

  return { render };
};
