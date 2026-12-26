import { html } from '../dom.js';
import { icon } from '../icons.js';

export const controlId = (name) => `inspector-${name}`;
const hintId = (name) => `${controlId(name)}-hint`;
const errorId = (name) => `${controlId(name)}-error`;
const labelId = (name) => `${controlId(name)}-label`;

export const focusKeyOf = (element) =>
  element.type === 'radio' ? `${element.name}=${element.value}` : element.name;

export const classes = (...names) => names.filter(Boolean).join(' ');

const isPlainEnter = (event) =>
  event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.isComposing;

const strictEquals = (left, right) => left === right;

export const button = ({ name, label, tone = 'default', iconName, onClick, disabled, tip, ariaLabel }) =>
  html(
    'button',
    {
      type: 'button',
      name,
      className: classes('button', `button-${tone}`, iconName && !label && 'button-icon'),
      disabled: Boolean(disabled),
      'data-tip': tip,
      'aria-label': label ? (iconName ? label : null) : (ariaLabel ?? tip),
      onClick,
    },
    iconName ? icon(iconName) : null,
    label ? html('span', { className: 'inspector-button-label' }, label) : null,
  );

export const field = (context, { name, label, tip, control, target = control, hint, group = false }) => {
  const error = context.errorFor(name);
  const described = [hint ? hintId(name) : null, error ? errorId(name) : null].filter(Boolean);
  if (target instanceof Element) {
    if (described.length > 0) target.setAttribute('aria-describedby', described.join(' '));
    if (error) target.setAttribute('aria-invalid', 'true');
    if (group) target.setAttribute('aria-labelledby', labelId(name));
    if (tip && !target.hasAttribute('data-tip')) target.setAttribute('data-tip', tip);
  }
  return html(
    'div',
    { className: classes('field', error && 'field-invalid') },
    group
      ? html('span', { className: 'field-label', id: labelId(name), 'data-tip': tip }, label)
      : html(
          'label',
          { className: 'field-label', for: controlId(name), id: labelId(name), 'data-tip': tip },
          label,
        ),
    html('div', { className: 'field-control' }, control),
    hint ? html('p', { className: 'field-hint', id: hintId(name) }, hint) : null,
    error ? html('p', { className: 'field-error', id: errorId(name) }, error) : null,
  );
};

const bindCommit = (element, context, { name, current, parse, apply, equals, deferWhileFocused, onEnter }) => {
  const commit = () => {
    if (element.value === element.defaultValue) {
      context.pass(name);
      return;
    }
    const result = parse(element.value);
    if ('error' in result) {
      element.value = element.defaultValue;
      context.fail(name, result.error);
      return;
    }
    element.defaultValue = element.value;
    context.pass(name);
    if (!equals(result.value, current)) apply(result.value);
  };
  element.addEventListener('change', () => {
    if (!deferWhileFocused || document.activeElement !== element) commit();
  });
  if (deferWhileFocused) element.addEventListener('blur', commit);
  element.addEventListener('keydown', (event) => {
    const multiline = element.tagName === 'TEXTAREA';
    if (isPlainEnter(event) && (!multiline || event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      commit();
      onEnter?.();
    } else if (event.key === 'Escape' && element.value !== element.defaultValue) {
      event.preventDefault();
      event.stopPropagation();
      element.value = element.defaultValue;
      context.pass(name);
    }
  });
  return element;
};

export const textInput = (
  context,
  { name, value, parse, apply, equals = strictEquals, type = 'text', list, className, tip, onEnter, ...rest },
) => {
  const element = html('input', {
    ...rest,
    type,
    name,
    id: controlId(name),
    className: classes('input', className),
    autocomplete: 'off',
    'data-tip': tip,
  });
  element.defaultValue = value === null ? '' : String(value);
  element.value = element.defaultValue;
  if (list) element.setAttribute('list', list);
  return bindCommit(element, context, {
    name,
    current: value,
    parse,
    apply,
    equals,
    deferWhileFocused: type === 'date',
    onEnter,
  });
};

export const affixed = (input, suffix, tip) =>
  html(
    'div',
    { className: 'input-affix' },
    input,
    html('span', { className: 'input-affix-text', 'data-tip': tip }, suffix),
  );

export const textArea = (context, { name, value, parse, apply, tip, ...rest }) => {
  const element = html('textarea', {
    ...rest,
    name,
    id: controlId(name),
    className: 'input textarea',
    'data-tip': tip,
  });
  element.defaultValue = value;
  element.value = value;
  return bindCommit(element, context, {
    name,
    current: value,
    parse,
    apply,
    equals: strictEquals,
    deferWhileFocused: false,
  });
};

export const datalist = (id, values) =>
  html('datalist', { id }, values.map((value) => html('option', { value })));

const optionElement = (selectedValue) => (option) =>
  html(
    'option',
    { value: option.value, selected: option.value === selectedValue, disabled: Boolean(option.disabled) },
    option.label,
  );

export const selectInput = ({ name, value, options, onChange, disabled, label, tip, className }) =>
  html(
    'select',
    {
      name,
      id: controlId(name),
      className: classes('select', className),
      disabled: Boolean(disabled),
      'aria-label': label,
      'data-tip': tip,
      onChange: (event) => onChange(event.currentTarget.value),
    },
    options.map((option) =>
      option.options
        ? html('optgroup', { label: option.label }, option.options.map(optionElement(value)))
        : optionElement(value)(option),
    ),
  );

export const checkbox = ({ name, label, checked, onChange, toggle = false, tip }) => {
  const element = html('input', {
    type: 'checkbox',
    name,
    id: controlId(name),
    className: toggle ? 'toggle' : 'checkbox',
    checked: Boolean(checked),
    switch: toggle,
    'data-tip': tip,
    onChange: (event) => onChange(event.currentTarget.checked),
  });
  return label
    ? html('label', { className: 'check-label', 'data-tip': tip }, element, label)
    : element;
};

export const rangeInput = ({ name, value, min, max, step, format, onCommit, tip, valueTip }) => {
  const output = html(
    'output',
    { className: 'range-value', for: controlId(name), 'data-tip': valueTip },
    format(value),
  );
  const element = html('input', {
    type: 'range',
    name,
    id: controlId(name),
    className: 'range',
    min,
    max,
    step,
    'data-tip': tip,
    onInput: (event) => {
      output.value = format(Number(event.currentTarget.value));
    },
    onChange: (event) => {
      const next = Number(event.currentTarget.value);
      event.currentTarget.defaultValue = event.currentTarget.value;
      if (next !== value) onCommit(next);
    },
  });
  element.defaultValue = String(value);
  element.value = element.defaultValue;
  return { control: html('div', { className: 'range-field' }, element, output), target: element };
};

const chipRemove = ({ name, removeLabel, removeTip, onRemove }) =>
  html(
    'button',
    {
      type: 'button',
      name,
      className: 'chip-remove',
      'data-tip': removeTip ?? removeLabel,
      'aria-label': removeLabel,
      onClick: onRemove,
    },
    icon('remove'),
  );

export const chip = ({ name, label, removeLabel, removeTip, onRemove, color, tag = 'li', tip }) =>
  html(
    tag,
    { className: 'chip', 'data-tip': tip },
    color ? html('span', { className: 'chip-swatch', style: { '--chip-color': color } }) : null,
    html('span', { className: 'chip-label' }, label),
    chipRemove({ name, removeLabel, removeTip, onRemove }),
  );

export const inline = (...children) => html('div', { className: 'inline-controls' }, children);

export const valueText = (text, tip) =>
  html('span', { className: 'inspector-value', 'data-tip': tip }, text);

export const linkButton = ({ name, label, tip, onClick, color }) =>
  html(
    'button',
    { type: 'button', name, className: 'inspector-link', 'data-tip': tip, onClick },
    color
      ? html('span', {
          className: 'inspector-swatch',
          style: { '--swatch-color': color },
          'data-tip': 'Group colour',
        })
      : null,
    html('span', { className: 'inspector-link-label' }, label),
  );

export const readout = (entries) =>
  html(
    'dl',
    { className: 'field-grid inspector-readout' },
    entries.map(({ term, value, tip }) =>
      html(
        'div',
        { className: 'field' },
        html('dt', { className: 'field-label', 'data-tip': tip }, term),
        html('dd', { className: 'field-control inspector-readout-value' }, value),
      ),
    ),
  );

export const section = (title, ...children) =>
  html(
    'section',
    { className: 'inspector-section' },
    title ? html('h3', { className: 'inspector-section-title' }, title) : null,
    children,
  );

export const fieldGrid = (...fields) => html('div', { className: 'field-grid' }, fields);

export const actionRow = (...children) => html('div', { className: 'inspector-actions' }, children);

export const spacer = () => html('span', { className: 'inspector-actions-spacer' });
