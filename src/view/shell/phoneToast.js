import { isPhoneShell } from '../../app/shellClass.js';
import { html } from '../dom.js';

export const TOAST_MS = 5000;

const UNDO_LABEL = 'Undo';
const REDO_LABEL = 'Redo';
const ACTION_TIPS = Object.freeze({
  [UNDO_LABEL]: 'Undo this change',
  [REDO_LABEL]: 'Redo this change',
});

export const historyMessage = (verb, label) => `${verb} ${label.toLowerCase()}`;

export const toastAction = (action) => {
  if (typeof action?.label !== 'string' || typeof action.run !== 'function') {
    throw new TypeError('A toast action needs a label and a run function');
  }
  const tip = action.tip ?? ACTION_TIPS[action.label];
  if (!tip) throw new RangeError(`Toast action "${action.label}" needs a tip`);
  return Object.freeze({ label: action.label, run: action.run, tip });
};

export const createPhoneToast = ({ host, getViewModel, undo }) => {
  let shown = null;
  let timer = 0;
  let documentKey = null;

  const hide = () => {
    clearTimeout(timer);
    timer = 0;
    shown = null;
    delete toast.dataset.shown;
  };

  const message = html('span', { class: 'phone-toast-message' });
  const button = html('button', {
    type: 'button',
    class: 'phone-toast-action',
    onClick: () => {
      const run = shown?.run;
      hide();
      run?.();
    },
  });
  const toast = html('div', { class: 'phone-toast', role: 'status' }, message, button);
  host.append(toast);

  const changed = (text, action = { label: UNDO_LABEL, run: undo }) => {
    if (typeof text !== 'string' || text.trim() === '') throw new TypeError('A toast needs a message');
    if (!isPhoneShell(getViewModel()?.shellClass)) return;
    const next = toastAction(action);
    clearTimeout(timer);
    shown = next;
    message.textContent = text;
    button.textContent = next.label;
    button.dataset.tip = next.tip;
    toast.dataset.shown = '';
    timer = setTimeout(hide, TOAST_MS);
  };

  return {
    feedback: Object.freeze({ changed }),
    render(viewModel) {
      const moved = viewModel.document.key !== documentKey;
      documentKey = viewModel.document.key;
      if (shown && (moved || !isPhoneShell(viewModel.shellClass))) hide();
    },
  };
};

export const withHistoryFeedback = ({ actions, feedback, history }) => {
  const step = (run, labelOf, verb, back) => () => {
    const label = labelOf(history());
    run();
    if (label !== null) feedback.changed(historyMessage(verb, label), back());
  };
  const viewActions = Object.freeze({
    ...actions,
    undo: step(
      () => actions.undo(),
      (state) => state.undoLabel,
      'Undid',
      () => ({ label: REDO_LABEL, run: () => viewActions.redo() }),
    ),
    redo: step(
      () => actions.redo(),
      (state) => state.redoLabel,
      'Redid',
      () => ({ label: UNDO_LABEL, run: () => viewActions.undo() }),
    ),
  });
  return viewActions;
};
