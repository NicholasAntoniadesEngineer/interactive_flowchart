import { html } from '../dom.js';
import { createPrintDialog } from './printDialog.js';
import { renderPrintDocument } from './printDocument.js';
import { buildPrintModel } from './printModel.js';
import { DEFAULT_PRINT_OPTIONS, pageSizeOf, printQueryOptions } from './printOptions.js';

const ERROR_TITLE = 'Print layout failed';

const errorPage = (size, error) =>
  html(
    'section',
    {
      class: 'print-page print-error-page',
      style: { '--print-page-width': `${size.width}mm`, '--print-page-height': `${size.height}mm` },
    },
    html('h1', { class: 'print-title' }, ERROR_TITLE),
    html('p', null, error.message),
  );

const pageRuleOf = (size) => `@page { size: ${size.width}mm ${size.height}mm; margin: 0; }`;

const inputsOf = (viewModel, options) => [
  viewModel.chart,
  viewModel.document.status,
  viewModel.metrics.fontStack,
  viewModel.today,
  options,
];

const sameInputs = (left, right) =>
  left !== null && left.length === right.length && left.every((value, position) => value === right[position]);

export const createPrintView = ({ actions }) => {
  const queryOptions = printQueryOptions(location.search);
  let options = queryOptions ?? DEFAULT_PRINT_OPTIONS;
  let openFromQuery = queryOptions !== null;
  let viewModel = null;
  let wantsOpen = false;
  let builtInputs = null;
  let result = { pages: [], clipped: 0, error: null };

  const root = html('div', { class: 'print-document' });
  const pageRule = html('style', { textContent: pageRuleOf(pageSizeOf(options)) });

  const build = () => {
    const inputs = inputsOf(viewModel, options);
    if (sameInputs(builtInputs, inputs)) return result;
    builtInputs = inputs;
    try {
      const { pages, size, clipped } = renderPrintDocument({
        root,
        model: buildPrintModel(viewModel, options),
        options,
      });
      pageRule.textContent = pageRuleOf(size);
      result = { pages, clipped, error: null };
    } catch (error) {
      const size = pageSizeOf(options);
      root.replaceChildren(errorPage(size, error));
      pageRule.textContent = pageRuleOf(size);
      result = { pages: [], clipped: 0, error };
    }
    return result;
  };

  const dialog = createPrintDialog({
    onOptions: (nextOptions) => {
      options = Object.freeze(nextOptions);
      if (viewModel) dialog.update(options, build());
    },
    onPrint: () => window.print(),
    onClose: () => {
      if (wantsOpen) actions.closePrint();
    },
  });

  document.head.append(pageRule);
  document.body.append(root, dialog.element);
  window.addEventListener('beforeprint', () => {
    if (viewModel) build();
  });

  return {
    render(nextViewModel) {
      viewModel = nextViewModel;
      wantsOpen = viewModel.printOpen;
      if (openFromQuery) {
        openFromQuery = false;
        if (!wantsOpen) {
          queueMicrotask(() => actions.printChart());
          return;
        }
      }
      if (wantsOpen) {
        dialog.update(options, build());
        if (!dialog.open) dialog.show();
      } else if (dialog.open) {
        dialog.close();
      }
    },
  };
};
