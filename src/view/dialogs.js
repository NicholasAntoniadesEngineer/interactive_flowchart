import { html, mount } from './dom.js';

const TITLE_ID = 'dialog-confirm-title';
const MESSAGE_ID = 'dialog-confirm-message';
const TONE_CLASSES = Object.freeze({
  default: 'button button-default',
  primary: 'button button-primary',
  danger: 'button button-danger',
});

const INPUT = Object.freeze({ keyboard: 'keyboard', mouse: 'mouse', touch: 'touch' });
const COARSE_POINTER_QUERY = '(pointer: coarse)';

let dialog = null;
let settle = null;
let confirmFocus = null;
let lastInput = null;

const watchInput = () => {
  if (lastInput) return;
  lastInput = matchMedia(COARSE_POINTER_QUERY).matches ? INPUT.touch : INPUT.mouse;
  document.addEventListener('pointerdown', (event) => {
    lastInput = event.pointerType === INPUT.mouse ? INPUT.mouse : INPUT.touch;
  }, true);
  document.addEventListener('keydown', () => {
    lastInput = INPUT.keyboard;
  }, true);
};

export const focusOpened = (element, preferred = null) => {
  const target = lastInput === INPUT.touch ? element : preferred ?? element;
  target.focus({ preventScroll: true });
};

export const isOutside = (element, event) => {
  const box = element.getBoundingClientRect();
  return (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  );
};

export const backdropCloser = (element, close) => (event) => {
  if (event.target === element && isOutside(element, event)) close();
};

export const createFocusReturn = () => {
  watchInput();
  let target = null;
  return {
    remember() {
      target = document.activeElement;
    },
    restore() {
      const previous = target;
      target = null;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    },
  };
};

const finish = (returnValue) => {
  const current = settle;
  settle = null;
  if (!current) return;
  confirmFocus.restore();
  current(returnValue);
};

const ensureDialog = () => {
  if (dialog?.isConnected) return dialog;
  confirmFocus = createFocusReturn();
  dialog = html('dialog', {
    className: 'dialog confirm-dialog',
    'aria-labelledby': TITLE_ID,
    'aria-describedby': MESSAGE_ID,
    tabIndex: -1,
    onClose: () => {
      if (!dialog.open) finish(dialog.returnValue);
    },
  });
  dialog.addEventListener('click', backdropCloser(dialog, () => dialog.close('')));
  document.body.append(dialog);
  return dialog;
};

const focusTargetOf = (buttons, choices) => {
  const index = ['primary', 'default'].map((tone) =>
    choices.findIndex((choice) => (choice.tone ?? 'default') === tone),
  ).find((candidate) => candidate >= 0);
  return buttons[index ?? 0] ?? null;
};

export const confirmChoice = ({ title, message, choices }) => {
  const element = ensureDialog();
  if (element.open) {
    const previous = settle;
    settle = null;
    element.close('');
    previous?.('');
  } else {
    confirmFocus.remember();
  }
  const buttons = choices.map((choice) =>
    html(
      'button',
      {
        type: 'submit',
        value: choice.id,
        className: TONE_CLASSES[choice.tone ?? 'default'] ?? TONE_CLASSES.default,
      },
      choice.label,
    ),
  );
  mount(
    element,
    html(
      'form',
      { method: 'dialog', className: 'dialog-body' },
      html('h2', { className: 'dialog-title', id: TITLE_ID }, title),
      message ? html('p', { className: 'dialog-message', id: MESSAGE_ID }, message) : null,
      html('div', { className: 'dialog-actions' }, buttons),
    ),
  );
  return new Promise((resolve) => {
    settle = (returnValue) =>
      resolve(choices.some((choice) => choice.id === returnValue) ? returnValue : null);
    element.returnValue = '';
    element.showModal();
    focusOpened(element, focusTargetOf(buttons, choices));
  });
};
