import { html } from './dom.js';

export const createSegmented = ({ name, label, options, onSelect, tipFor }) => {
  const inputs = options.map((option) =>
    html('input', {
      type: 'radio',
      name,
      value: option.id,
      onChange: (event) => {
        if (event.target.checked) onSelect(option.id);
      },
    }),
  );
  return {
    element: html(
      'div',
      { class: 'segmented', role: 'radiogroup', 'aria-label': label },
      options.map((option, index) =>
        html(
          'label',
          { class: 'segmented-option', 'data-tip': tipFor(option) },
          inputs[index],
          option.label,
        ),
      ),
    ),
    update(activeId) {
      for (const input of inputs) input.checked = input.value === activeId;
    },
  };
};
