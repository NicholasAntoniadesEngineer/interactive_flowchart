import { MOBILE_PANES } from '../../app/mobilePane.js';
import { createSegmented } from '../segmented.js';

const PANE_TIPS = Object.freeze({
  list: 'Show the task list',
  timeline: 'Show the timeline',
});

export const createPaneSwitch = ({ actions }) => {
  const switcher = createSegmented({
    name: 'mobile-pane',
    label: 'View',
    options: MOBILE_PANES,
    onSelect: (pane) => actions.setMobilePane(pane),
    tipFor: (option) => PANE_TIPS[option.id],
  });
  switcher.element.classList.add('pane-switch');

  return {
    element: switcher.element,
    render(viewModel) {
      switcher.update(viewModel.mobilePane);
    },
  };
};
