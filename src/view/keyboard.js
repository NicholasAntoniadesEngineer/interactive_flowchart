import { ZOOM_STEP } from './timeline/zoomMath.js';
import {
  ChartEditError,
  MOVE_DOWN,
  MOVE_UP,
  indentTask,
  movePhase,
  moveTask,
  outdentTask,
} from '../domain/chartEdits.js';

const TEXT_ENTRY_TYPES = new Set([
  'text',
  'search',
  'email',
  'url',
  'tel',
  'password',
  'number',
  'date',
  'datetime-local',
  'time',
  'month',
  'week',
]);
const ARROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const ARROW_CONTROL_SELECTOR = 'input[type="radio"], input[type="range"], select';
const TYPEAHEAD_SELECTOR = 'select';
const CHARACTER_LENGTH = 1;
const OVERLAY_SELECTOR = 'dialog[open], [popover]:popover-open';
const OPEN_OVERLAY_SELECTOR = 'dialog[open], [popover="auto"]:popover-open';
const TABLE_SELECTOR = '[role="treegrid"]';
const MOVE_KEYS = Object.freeze({ ArrowUp: MOVE_UP, ArrowDown: MOVE_DOWN });

const isTextEntry = (element) => {
  if (element.isContentEditable || element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLInputElement && TEXT_ENTRY_TYPES.has(element.type);
};

const hasModifier = (event) => event.metaKey || event.ctrlKey || event.altKey;

const isBlocked = (event) => {
  if (document.querySelector(OPEN_OVERLAY_SELECTOR)) return true;
  const element = event.target;
  if (!(element instanceof Element)) return false;
  if (isTextEntry(element) || element.closest(OVERLAY_SELECTOR)) return true;
  if (ARROW_KEYS.has(event.key) && element.matches(ARROW_CONTROL_SELECTOR)) return true;
  return (
    event.key.length === CHARACTER_LENGTH &&
    !hasModifier(event) &&
    element.matches(TYPEAHEAD_SELECTOR)
  );
};

const isDeleteKey = (key) => key === 'Delete' || key === 'Backspace';

const canApply = (chart, taskId, transform) => {
  try {
    transform(chart, taskId);
    return true;
  } catch (error) {
    if (error instanceof ChartEditError) return false;
    throw error;
  }
};

const nestingCommand = (event, viewModel, actions) => {
  const task = viewModel.selectedTask;
  if (!task || !(event.target instanceof Element) || !event.target.closest(TABLE_SELECTOR)) {
    return null;
  }
  const [label, transform] = event.shiftKey
    ? ['Outdent task', outdentTask]
    : ['Indent task', indentTask];
  if (!canApply(viewModel.chart, task.id, transform)) return null;
  return () => actions.edit(label, (chart) => transform(chart, task.id));
};

const moveCommand = (step, viewModel, actions) => {
  if (viewModel.selectedTasks.length > 0) return () => {};
  const task = viewModel.selectedTask;
  if (task) {
    if (moveTask(viewModel.chart, task.id, step) === viewModel.chart) return () => {};
    return () => actions.moveTask(task.id, step);
  }
  const phase = viewModel.selectedPhase;
  if (phase) {
    if (movePhase(viewModel.chart, phase.id, step) === viewModel.chart) return () => {};
    return () => actions.edit('Move group', (chart) => movePhase(chart, phase.id, step));
  }
  return null;
};

const isMoveChord = (event) =>
  (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && Object.hasOwn(MOVE_KEYS, event.key);

const COPY_KEY = 'c';
const CUT_KEY = 'x';

const hasTextSelection = () => {
  const selected = document.getSelection();
  return Boolean(selected) && !selected.isCollapsed;
};

const clipboardCommand = (key, viewModel, actions) => {
  if (viewModel.selection?.kind !== 'tasks' || hasTextSelection()) return null;
  return key === COPY_KEY ? () => actions.copySelection() : () => actions.cutSelection();
};

const primaryCommand = (event, viewModel, actions) => {
  if (event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? () => actions.redo() : () => actions.undo();
  if (key === 'a' && !event.shiftKey) return () => actions.selectAllTasks();
  if ((key === COPY_KEY || key === CUT_KEY) && !event.shiftKey) {
    return clipboardCommand(key, viewModel, actions);
  }
  return null;
};

const commandFor = (event, viewModel, actions) => {
  const key = event.key;
  if (isMoveChord(event)) return moveCommand(MOVE_KEYS[key], viewModel, actions);
  if (event.metaKey || event.ctrlKey) return primaryCommand(event, viewModel, actions);
  if (key === 'Tab' && !event.altKey) return nestingCommand(event, viewModel, actions);
  if (hasModifier(event)) return null;
  if (key === 'Escape' && viewModel.selection) return () => actions.clearSelection();
  if (key === 'ArrowUp') return () => actions.selectRelative(-1);
  if (key === 'ArrowDown') return () => actions.selectRelative(1);
  if (isDeleteKey(key) && viewModel.selection) return () => actions.deleteSelection();
  if (key.toLowerCase() === 'n' && !event.shiftKey) return () => actions.addTask();
  return null;
};

const ZOOM_IN_KEYS = Object.freeze(['+', '=']);
const ZOOM_OUT_KEYS = Object.freeze(['-', '_']);

const ROW_IN_CODE = 'Equal';
const ROW_OUT_CODE = 'Minus';

export const zoomCommand = (event, zoomBy, zoomRowsBy) => {
  if (event.metaKey || event.ctrlKey) return null;
  if (event.altKey) {
    if (event.code === ROW_IN_CODE) return () => zoomRowsBy(ZOOM_STEP);
    if (event.code === ROW_OUT_CODE) return () => zoomRowsBy(1 / ZOOM_STEP);
    return null;
  }
  if (ZOOM_IN_KEYS.includes(event.key)) return () => zoomBy(ZOOM_STEP);
  if (ZOOM_OUT_KEYS.includes(event.key)) return () => zoomBy(1 / ZOOM_STEP);
  return null;
};

const PLAIN_TEXT = 'text/plain';

const isPasteBlocked = (event) => {
  if (document.querySelector(OPEN_OVERLAY_SELECTOR)) return true;
  const element = event.target;
  if (!(element instanceof Element)) return false;
  return isTextEntry(element) || element.closest(OVERLAY_SELECTOR) !== null;
};

export const installKeyboardShortcuts = ({ target, actions, getViewModel, zoomBy, zoomRowsBy }) => {
  if (typeof zoomBy !== 'function' || typeof zoomRowsBy !== 'function') {
    throw new TypeError('Keyboard shortcuts need zoomBy and zoomRowsBy');
  }
  const onKeydown = (event) => {
    if (event.defaultPrevented || event.isComposing || isBlocked(event)) return;
    const viewModel = getViewModel();
    if (!viewModel) return;
    const command = zoomCommand(event, zoomBy, zoomRowsBy) ?? commandFor(event, viewModel, actions);
    if (!command) return;
    event.preventDefault();
    command();
  };
  const onPaste = (event) => {
    if (event.defaultPrevented || isPasteBlocked(event) || !getViewModel()) return;
    const text = event.clipboardData?.getData(PLAIN_TEXT) ?? '';
    if (actions.pasteText(text)) event.preventDefault();
  };
  target.addEventListener('keydown', onKeydown);
  target.addEventListener('paste', onPaste);
  return () => {
    target.removeEventListener('keydown', onKeydown);
    target.removeEventListener('paste', onPaste);
  };
};
