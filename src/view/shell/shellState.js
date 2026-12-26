import { requireShellClass } from '../../app/shellClass.js';
import { boardFlag } from './boardFlags.js';

const SHELL_FLAG = '--shell-class';
const FLAG_SHOWN = 'shown';
const FLAG_HIDDEN = 'hidden';

const hasSelection = (viewModel) =>
  viewModel.selectedTask !== null || viewModel.selectedTasks.length > 0 || viewModel.selectedPhase !== null;

export const isEditorOpen = (viewModel) => viewModel.chartDetailsOpen || hasSelection(viewModel);

export const readShellClass = (workspace) => requireShellClass(boardFlag(workspace, SHELL_FLAG));

export const watchShellClass = ({ workspace, body, onChange }) => {
  let shown = null;
  const check = () => {
    const shellClass = readShellClass(workspace);
    if (shellClass === shown) return;
    shown = shellClass;
    onChange(shellClass);
  };
  let frame = 0;
  const settle = () => {
    frame = 0;
    check();
  };
  const resized = () => {
    check();
    if (frame === 0) frame = requestAnimationFrame(settle);
  };
  check();
  new ResizeObserver(resized).observe(body);
  return Object.freeze({ check });
};

const shownFlag = (label) => (shown) => {
  if (typeof shown !== 'boolean') throw new TypeError(`${label} must be true or false`);
  return shown ? FLAG_SHOWN : FLAG_HIDDEN;
};

export const namesFlag = shownFlag('Show names');
export const gridFlag = shownFlag('Show grid');

export const applyShell = (root, viewModel) => {
  root.dataset.mobilePane = viewModel.mobilePane;
  root.dataset.names = namesFlag(viewModel.showNames);
  root.dataset.grid = gridFlag(viewModel.showGrid);
  root.dataset.editorOpen = String(isEditorOpen(viewModel));
  root.dataset.shellClass = requireShellClass(viewModel.shellClass);
  root.dataset.listCollapsed = String(viewModel.collapsedPanels.list);
  root.dataset.editorCollapsed = String(viewModel.collapsedPanels.editor);
};
