import { html } from '../dom.js';
import { formatDateRange } from '../format.js';
import { taskTiming } from './inspectorModel.js';

export const taskList = ({ tasks, viewModel, context, label, tip }) =>
  html(
    'ul',
    { className: 'inspector-task-list', 'aria-label': label },
    tasks.map((task) => {
      const timing = taskTiming(task, viewModel.schedule);
      return html(
        'li',
        null,
        html(
          'button',
          {
            type: 'button',
            name: `select-task-${task.id}`,
            className: 'inspector-task-item',
            'data-tip': tip,
            onClick: () => context.actions.selectTask(task.id),
          },
          html('span', { className: 'inspector-task-name' }, task.name),
          html(
            'span',
            { className: 'inspector-task-dates' },
            formatDateRange(timing.start, timing.finish),
          ),
        ),
      );
    }),
  );
