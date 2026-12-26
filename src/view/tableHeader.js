import { html, mount } from './dom.js';
import { CARD_LAYOUT, LINE_LAYOUT } from './listRowModel.js';
import { collapsedAfterReveal } from '../app/collapsible.js';
import { buildSummaryStrip, summarizeChart } from './listSummary.js';
import { TABLE_COLUMNS } from './tableRows.js';

const BROWSE = 'browse';

const columnHeader = () =>
  html(
    'div',
    { class: 'table-header', 'aria-hidden': 'true' },
    TABLE_COLUMNS.map((column) =>
      html('div', { class: `cell cell-${column.id}`, 'data-tip': column.tip }, column.label),
    ),
  );

const nameHeader = () =>
  html(
    'div',
    { class: 'list-heading', 'aria-hidden': 'true' },
    html('span', { 'data-tip': 'Task name. Tap a task to edit it' }, 'Task'),
  );

export const createTableHeader = ({ host, actions, touch }) => {
  let shown = null;
  let latest = null;

  const reveal = (taskId) => {
    const { chart, collapsedIds } = latest;
    const remaining = collapsedAfterReveal(chart, collapsedIds, taskId);
    if (remaining.length !== collapsedIds.size) actions.setCollapsed(remaining);
    actions.selectTask(taskId);
  };

  const contentOf = (viewModel, layout) => {
    if (layout === CARD_LAYOUT) {
      return { layout, summary: summarizeChart(viewModel), active: touch.mode().kind === BROWSE };
    }
    return { layout };
  };

  const build = (content) => {
    if (content.layout === CARD_LAYOUT) {
      return buildSummaryStrip(content.summary, { active: content.active, reveal });
    }
    return content.layout === LINE_LAYOUT ? nameHeader() : columnHeader();
  };

  return {
    render(viewModel, layout) {
      latest = viewModel;
      const content = contentOf(viewModel, layout);
      const signature = JSON.stringify(content);
      if (signature === shown) return;
      shown = signature;
      mount(host, build(content));
    },
  };
};
