import { findTask } from '../../domain/chart.js';
import { html, mount } from '../dom.js';
import { icon } from '../icons.js';
import { createPaneSwitch } from './paneSwitch.js';
import { phonePlacement } from './phonePlacement.js';

const BROWSE = 'browse';
const SELECT = 'select';
const LINK = 'link';
const LINK_PROMPT = 'Tap the task that must finish first';
const SELECT_PROMPT = 'Tap tasks to select';

const TIPS = Object.freeze({
  today: 'Scroll the timeline to today',
  add: 'Add a task below the selection',
  done: 'Leave select mode and clear the selection',
  edit: 'Edit the selected tasks',
  delete: 'Delete the selected tasks',
  cancel: 'Stop picking a task',
});

const isEnabled = (button) => button.getAttribute('aria-disabled') !== 'true';

const setEnabled = (button, enabled) => button.setAttribute('aria-disabled', String(!enabled));

const textButton = ({ label, tip, run, tone = 'button-ghost' }) =>
  html(
    'button',
    {
      type: 'button',
      class: `button ${tone} mode-bar-button`,
      'data-tip': tip,
      onClick: (event) => {
        if (isEnabled(event.currentTarget)) run();
      },
    },
    label,
  );

export const createTodayButton = ({ timeline, getViewModel }) =>
  html(
    'button',
    {
      type: 'button',
      class: 'button button-ghost phone-today',
      'data-tip': TIPS.today,
      onClick: () => timeline.scrollToDay(getViewModel().today),
    },
    icon('today'),
    html('span', { class: 'phone-today-label' }, 'Today'),
  );

export const createAddButton = ({ actions, getViewModel }) =>
  html(
    'button',
    {
      type: 'button',
      class: 'button button-primary button-icon phone-add',
      'aria-label': 'Add task',
      'data-tip': TIPS.add,
      onClick: () => actions.addTask(phonePlacement(getViewModel())),
    },
    icon('plus'),
  );

export const selectionPrompt = (count) => (count === 0 ? SELECT_PROMPT : `${count} selected`);

export const createModeBar = ({ actions, touch }) => {
  let latest = null;

  const deleteSelected = async () => {
    const ids = [...latest.selectedTaskIds];
    await actions.deleteTasks(ids);
    if (ids.every((id) => !findTask(latest.chart, id))) touch.cancel();
  };

  const title = html('span', { class: 'mode-bar-title', role: 'status' });
  const edit = textButton({ label: 'Edit', tip: TIPS.edit, run: () => touch.cancel() });
  const remove = textButton({ label: 'Delete', tip: TIPS.delete, run: deleteSelected, tone: 'button-ghost button-danger' });
  const selectBar = html(
    'div',
    { class: 'mode-bar', dataset: { mode: SELECT } },
    textButton({
      label: 'Done',
      tip: TIPS.done,
      run: () => {
        actions.clearSelection();
        touch.cancel();
      },
      tone: 'button-ghost mode-bar-done',
    }),
    title,
    edit,
    remove,
  );
  const linkBar = html(
    'div',
    { class: 'mode-bar', dataset: { mode: LINK } },
    icon('link'),
    html('span', { class: 'mode-bar-title' }, LINK_PROMPT),
    textButton({ label: 'Cancel', tip: TIPS.cancel, run: () => touch.cancel() }),
  );

  return {
    elements: [selectBar, linkBar],
    render(viewModel) {
      latest = viewModel;
      const { kind } = touch.mode();
      const count = viewModel.selectedTaskIds.size;
      selectBar.hidden = kind !== SELECT;
      linkBar.hidden = kind !== LINK;
      title.textContent = selectionPrompt(count);
      setEnabled(edit, count > 0);
      setEnabled(remove, count > 0);
    },
  };
};

export const createPhoneBar = ({ host, actions, touch, timeline, getViewModel }) => {
  const paneSwitch = createPaneSwitch({ actions });
  const browse = html(
    'div',
    { class: 'phone-bar-browse' },
    paneSwitch.element,
    createTodayButton({ timeline, getViewModel }),
    createAddButton({ actions, getViewModel }),
  );
  const modeBar = createModeBar({ actions, touch });
  mount(host, browse, modeBar.elements);

  return {
    render(viewModel) {
      paneSwitch.render(viewModel);
      modeBar.render(viewModel);
      browse.hidden = touch.mode().kind !== BROWSE;
    },
  };
};
