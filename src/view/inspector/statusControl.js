import { TASK_STATUSES } from '../../domain/chart.js';
import { html } from '../dom.js';
import { STATUS_LABELS } from '../format.js';
import { selectInput } from './fields.js';

const MIXED_VALUE = '';
const MIXED_LABEL = 'Mixed';

export const statusControl = ({ name = 'status', status, tip, onChange }) => {
  const mixed = status === null;
  const element = selectInput({
    name,
    value: mixed ? MIXED_VALUE : status,
    label: 'Status',
    tip,
    className: 'inspector-status-select',
    options: [
      ...(mixed ? [{ value: MIXED_VALUE, label: MIXED_LABEL, disabled: true }] : []),
      ...TASK_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] })),
    ],
    onChange: (value) => {
      if (value !== MIXED_VALUE && value !== status) onChange(value);
    },
  });
  return {
    target: element,
    control: html(
      'div',
      { className: 'inspector-status' },
      html('span', {
        className: `inspector-status-dot inspector-status-${mixed ? 'mixed' : status}`,
        'aria-hidden': 'true',
        'data-tip': 'Colour of the current status',
      }),
      element,
    ),
  };
};
