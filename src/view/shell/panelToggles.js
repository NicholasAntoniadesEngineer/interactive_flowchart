import { html } from '../dom.js';
import { icon } from '../icons.js';

const WIDE_SHELL = 'wide';
const RIGHT_SIDE = 'right';

const PANEL_TOGGLES = Object.freeze({
  list: Object.freeze({
    name: 'task list',
    controls: 'table-body',
    className: 'panel-toggle--list',
    icons: () => Object.freeze({ open: 'chevronLeft', collapsed: 'chevronRight' }),
  }),
  editor: Object.freeze({
    name: 'task editor',
    controls: 'inspector',
    className: 'panel-toggle--editor',
    icons: (viewModel) =>
      viewModel.shellClass === WIDE_SHELL && viewModel.metrics.panelPosition === RIGHT_SIDE
        ? Object.freeze({ open: 'chevronRight', collapsed: 'chevronLeft' })
        : Object.freeze({ open: 'down', collapsed: 'up' }),
  }),
});

const labelFor = (panel, collapsed) => `${collapsed ? 'Show' : 'Hide'} the ${PANEL_TOGGLES[panel].name}`;

const createToggle = (panel, actions) => {
  const spec = PANEL_TOGGLES[panel];
  let shown = null;
  const element = html('button', {
    type: 'button',
    class: `panel-toggle ${spec.className}`,
    'aria-controls': spec.controls,
    onClick: () => actions.togglePanel(panel),
  });
  return Object.freeze({
    element,
    render(viewModel) {
      const collapsed = viewModel.collapsedPanels[panel];
      const icons = spec.icons(viewModel);
      const iconName = collapsed ? icons.collapsed : icons.open;
      const key = `${collapsed}:${iconName}`;
      if (key === shown) return;
      shown = key;
      const label = labelFor(panel, collapsed);
      element.setAttribute('aria-expanded', String(!collapsed));
      element.setAttribute('aria-label', label);
      element.dataset.tip = label;
      element.replaceChildren(icon(iconName));
    },
  });
};

export const createPanelToggles = ({ board, workspace, actions }) => {
  const list = createToggle('list', actions);
  const editor = createToggle('editor', actions);
  board.append(html('div', { class: 'panel-dock panel-dock--list' }, list.element));
  workspace.append(editor.element);
  return Object.freeze({
    render(viewModel) {
      list.render(viewModel);
      editor.render(viewModel);
    },
  });
};
