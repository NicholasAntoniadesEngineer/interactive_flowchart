import { html } from '../dom.js';
import { SUMMARY_SEPARATOR } from '../format.js';
import { button, classes, controlId } from './fields.js';
import { formatFactRange } from './inspectorFormat.js';

const PHONE_LAYOUT = 'phone';

export const criticalMark = () => html('span', { className: 'inspector-fact-critical' }, 'Critical');

export const detailFact = (...parts) =>
  html(
    'span',
    { className: 'inspector-fact' },
    parts.filter(Boolean).flatMap((part, index) => (index === 0 ? [part] : [SUMMARY_SEPARATOR, part])),
  );

export const rangeFact = (firstDay, lastDay) => {
  const range = formatFactRange(firstDay, lastDay);
  return html(
    'span',
    { className: 'inspector-fact' },
    html('span', { className: 'inspector-fact-wide' }, range.wide),
    html('span', { className: 'inspector-fact-narrow' }, range.narrow),
  );
};

export const peekRow = ({ className, label, labelFor, tip, error, errorId }, ...children) =>
  html(
    'div',
    { className: classes('inspector-peek-row', className) },
    label
      ? html('label', { className: 'inspector-peek-label', for: controlId(labelFor), 'data-tip': tip }, label)
      : null,
    children,
    error ? html('p', { className: 'field-error', role: 'alert', id: errorId }, error) : null,
  );

const navigation = (neighbours, actions) => [
  button({
    name: 'previous-task',
    iconName: 'chevronLeft',
    tone: 'ghost',
    ariaLabel: 'Previous',
    tip: 'Select the row above (Up arrow)',
    disabled: !neighbours.hasPrevious,
    onClick: () => actions.selectRelative(-1),
  }),
  button({
    name: 'next-task',
    iconName: 'chevronRight',
    tone: 'ghost',
    ariaLabel: 'Next',
    tip: 'Select the row below (Down arrow)',
    disabled: !neighbours.hasNext,
    onClick: () => actions.selectRelative(1),
  }),
];

const head = (panel, { grabber, neighbours, actions, onClose }) =>
  html(
    'div',
    { className: 'inspector-peek-head' },
    grabber,
    panel.color
      ? html('span', {
          className: 'inspector-swatch',
          style: { '--swatch-color': panel.color },
          'data-tip': 'Group colour',
        })
      : null,
    html('p', { className: 'inspector-facts', 'data-tip': panel.factsTip }, panel.facts),
    panel.navigation ? navigation(neighbours, actions) : null,
    button({
      name: 'close-inspector',
      ariaLabel: 'Close',
      tip: 'Close the task editor (Esc)',
      iconName: 'close',
      tone: 'ghost',
      onClick: onClose,
    }),
  );

const nameRow = (panel, context) => {
  const error = panel.titleName ? context.errorFor(panel.titleName) : null;
  if (error) panel.title.setAttribute('aria-invalid', 'true');
  return html(
    'div',
    { className: 'inspector-peek-name' },
    panel.title,
    error ? html('p', { className: 'field-error', role: 'alert' }, error) : null,
  );
};

export const phoneRoot = (panel, context, options) =>
  html(
    'div',
    {
      className: 'inspector-panel controls-compact',
      tabIndex: -1,
      dataset: { layout: PHONE_LAYOUT },
    },
    html(
      'div',
      { className: 'inspector-stack' },
      html(
        'div',
        { className: 'inspector-peek' },
        head(panel, options),
        nameRow(panel, context),
        panel.peek,
      ),
      html('div', { className: 'inspector-body' }, panel.sections),
    ),
  );
