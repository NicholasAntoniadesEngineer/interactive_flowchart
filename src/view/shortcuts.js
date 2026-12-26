export const SHORTCUT_KEYS = Object.freeze({
  undo: '⌘Z',
  redo: '⇧⌘Z',
  addTask: 'N',
  deleteSelection: '⌫',
  indent: 'Tab',
  outdent: '⇧Tab',
  selectAll: '⌘A',
  copy: '⌘C',
  cut: '⌘X',
  paste: '⌘V',
  clearSelection: 'Esc',
  rename: 'Return',
  moveUp: '⌘↑',
  moveDown: '⌘↓',
  zoomIn: '+',
  zoomOut: '−',
});

export const withShortcut = (sentence, shortcutId) => {
  const keys = SHORTCUT_KEYS[shortcutId];
  if (!keys) throw new RangeError(`Unknown shortcut "${shortcutId}"`);
  return `${sentence} (${keys})`;
};
