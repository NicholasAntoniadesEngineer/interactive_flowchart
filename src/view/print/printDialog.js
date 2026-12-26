import { backdropCloser, createFocusReturn, focusOpened } from '../dialogs.js';
import { html, mount } from '../dom.js';
import { icon } from '../icons.js';
import { formatCount } from '../format.js';
import { createSegmented } from '../segmented.js';
import { CONTENTS, ORIENTATIONS, PAPERS, contentOf, paperOf } from './printOptions.js';

const TITLE_ID = 'print-title';
const SCALE_PROPERTY = '--print-preview-scale';
const SHEET_WIDTH_PROPERTY = '--print-sheet-width';
const SHEET_HEIGHT_PROPERTY = '--print-sheet-height';

const field = (label, control) =>
  html(
    'div',
    { class: 'print-option' },
    html('span', { class: 'print-option-label' }, label),
    control,
  );

const CONTENT_TIPS = Object.freeze({
  timeline: 'Print the timeline only',
  tasks: 'Print the task list only',
  both: 'Print the timeline, then the task list',
});

const previewSheet = (page) => {
  const box = page.getBoundingClientRect();
  return html(
    'div',
    {
      class: 'print-preview-sheet',
      style: { [SHEET_WIDTH_PROPERTY]: `${box.width}px`, [SHEET_HEIGHT_PROPERTY]: `${box.height}px` },
    },
    page.cloneNode(true),
  );
};

const checkOption = ({ label, tip, onToggle }) => {
  const input = html('input', {
    type: 'checkbox',
    class: 'checkbox',
    onChange: (event) => onToggle(event.target.checked),
  });
  return {
    input,
    element: html('label', { class: 'check-label print-check', 'data-tip': tip }, input, label),
  };
};

export const createPrintDialog = ({ onOptions, onPrint, onClose }) => {
  let options = null;
  let pageWidth = 0;

  const update = (patch) => onOptions({ ...options, ...patch });

  const paper = createSegmented({
    name: 'print-paper',
    label: 'Paper',
    options: PAPERS,
    onSelect: (id) => update({ paper: id }),
    tipFor: (option) => `Lay out pages for ${option.label} paper`,
  });
  const orientation = createSegmented({
    name: 'print-orientation',
    label: 'Orientation',
    options: ORIENTATIONS,
    onSelect: (id) => update({ orientation: id }),
    tipFor: (option) => `Print in ${option.label.toLowerCase()}`,
  });
  const content = createSegmented({
    name: 'print-content',
    label: 'Content',
    options: CONTENTS,
    onSelect: (id) => update({ content: id }),
    tipFor: (option) => CONTENT_TIPS[option.id],
  });
  const notes = checkOption({
    label: 'Notes',
    tip: 'Add a notes column to the task list',
    onToggle: (checked) => update({ notes: checked }),
  });
  const completed = checkOption({
    label: 'Completed tasks',
    tip: 'Include tasks marked done',
    onToggle: (checked) => update({ completed: checked }),
  });
  const summary = html('p', { class: 'print-summary', role: 'status' });
  const hint = html('p', { class: 'print-hint' });
  const pagesHost = html('div', { class: 'print-preview-pages' });
  const preview = html(
    'div',
    { class: 'print-preview', 'aria-label': 'Preview', role: 'region', tabIndex: 0 },
    pagesHost,
  );

  let hostWidth = 0;
  const applyScale = () => {
    if (pageWidth <= 0 || hostWidth <= 0) return;
    pagesHost.style.setProperty(SCALE_PROPERTY, String(Math.min(1, hostWidth / pageWidth)));
  };
  new ResizeObserver(([entry]) => {
    const width = entry.contentBoxSize[0].inlineSize;
    if (width === hostWidth) return;
    hostWidth = width;
    requestAnimationFrame(applyScale);
  }).observe(pagesHost);

  const closeButton = html(
    'button',
    {
      type: 'button',
      class: 'button button-ghost button-icon print-dialog-close',
      'aria-label': 'Close',
      'data-tip': 'Close the print preview (Esc)',
      onClick: () => dialog.close(),
    },
    icon('close'),
  );
  const printButton = html(
    'button',
    {
      type: 'button',
      class: 'button button-primary',
      'data-tip': 'Open the system print dialog (⌘P)',
      onClick: () => onPrint(),
    },
    icon('print'),
    html('span', null, 'Print'),
  );

  const focusReturn = createFocusReturn();
  const dialog = html('dialog', {
    class: 'dialog print-dialog',
    'aria-labelledby': TITLE_ID,
    tabIndex: -1,
    onClose: () => {
      focusReturn.restore();
      onClose();
    },
  });
  dialog.addEventListener('click', backdropCloser(dialog, () => dialog.close()));

  mount(
    dialog,
    html(
      'div',
      { class: 'print-dialog-body controls-compact' },
      html(
        'div',
        { class: 'print-dialog-header' },
        html('h2', { class: 'dialog-title', id: TITLE_ID }, 'Print'),
        closeButton,
      ),
      html(
        'div',
        { class: 'print-dialog-layout' },
        html(
          'div',
          { class: 'print-options' },
          field('Paper', paper.element),
          field('Orientation', orientation.element),
          field('Content', content.element),
          html('div', { class: 'print-checks' }, notes.element, completed.element),
          summary,
          hint,
        ),
        preview,
      ),
      html(
        'div',
        { class: 'dialog-actions print-dialog-actions' },
        html(
          'button',
          {
            type: 'button',
            class: 'button',
            'data-tip': 'Close the print preview (Esc)',
            onClick: () => dialog.close(),
          },
          'Close',
        ),
        printButton,
      ),
    ),
  );

  return {
    element: dialog,
    update(nextOptions, result) {
      options = nextOptions;
      paper.update(options.paper);
      orientation.update(options.orientation);
      content.update(options.content);
      notes.input.checked = options.notes;
      notes.input.disabled = !contentOf(options).taskList;
      completed.input.checked = options.completed;
      hint.textContent = `Choose ${paperOf(options).label} ${options.orientation} in the print dialog.`;
      if (result.error) {
        summary.textContent = `Layout failed: ${result.error.message}`;
        summary.classList.add('is-error');
        pagesHost.replaceChildren();
        printButton.disabled = true;
        return;
      }
      summary.classList.remove('is-error');
      printButton.disabled = false;
      const pageCount = formatCount(result.pages.length, 'page', 'pages');
      summary.textContent =
        result.clipped > 0
          ? `${pageCount}, ${formatCount(result.clipped, 'row', 'rows')} cut to fit`
          : pageCount;
      mount(pagesHost, result.pages.map(previewSheet));
      pageWidth = result.pages[0].getBoundingClientRect().width;
      applyScale();
    },
    get open() {
      return dialog.open;
    },
    show() {
      focusReturn.remember();
      dialog.showModal();
      hostWidth = pagesHost.clientWidth;
      applyScale();
      focusOpened(dialog, printButton);
    },
    close() {
      dialog.close();
    },
  };
};
