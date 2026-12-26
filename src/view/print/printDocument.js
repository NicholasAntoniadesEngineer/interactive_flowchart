import { html } from '../dom.js';
import { paginateRows } from './paginate.js';
import { masthead, pageFooter, runningHeader } from './printHeader.js';
import { readPrintMetrics } from './printMetrics.js';
import { contentOf, pageSizeOf } from './printOptions.js';
import { createPrintScale } from './printScale.js';
import { isRowClipped, rowKeyOf, taskListTable } from './taskListPage.js';
import { timelinePage } from './timelinePage.js';

const BANDS = 2;
const TIMELINE_SECTION = 'Timeline';
const TASK_LIST_SECTION = 'Task list';
const MEASURE_TOLERANCE = 1;
const ALTERNATE_EVERY = 2;

const pageStyleOf = (size, paper) => ({
  paper,
  style: {
    '--print-page-width': `${size.width}mm`,
    '--print-page-height': `${size.height}mm`,
  },
});

const pageShell = ({ pageStyle, top, body, footer, section }) => {
  const bodyElement = html('div', { class: 'print-page-body' }, body);
  const page = html(
    'section',
    { class: 'print-page', style: pageStyle.style, dataset: { section, paper: pageStyle.paper } },
    top,
    bodyElement,
    footer,
  );
  return { page, bodyElement };
};

const heightOf = (element) => element.getBoundingClientRect().height;

const measureBody = (root, shell) => {
  root.append(shell.page);
  const box = shell.bodyElement.getBoundingClientRect();
  shell.page.remove();
  return { width: box.width, height: box.height };
};

const continuationOf = (row) => ({ kind: 'phase', id: row.phase.id, phase: row.phase, span: row.phaseSpan });

const timelineLayout = ({ model, metrics, bodyWidth }) => {
  const labelWidth = Math.floor(Math.min(bodyWidth * metrics.labelShare, metrics.labelMax));
  const chartWidth = Math.floor(bodyWidth - labelWidth);
  const scale = createPrintScale({
    projectStart: model.projectStart,
    projectEnd: model.projectEnd,
    width: chartWidth,
    metrics,
  });
  return { labelWidth, chartWidth, scale, metrics };
};

const measureTable = ({ root, model, options, pageStyle, alternateIds }) => {
  const table = taskListTable({
    entries: model.rows.map((row) => ({ row, continued: false })),
    notes: options.notes,
    alternateIds,
  });
  const shell = pageShell({ pageStyle, top: null, body: table, footer: null, section: TASK_LIST_SECTION });
  root.append(shell.page);
  const headHeight = heightOf(table.tHead);
  const bodyRows = [...table.tBodies[0].rows];
  const heights = new Map(bodyRows.map((tableRow) => [tableRow.dataset.rowKey, heightOf(tableRow)]));
  const clippedKeys = new Set(bodyRows.filter(isRowClipped).map((tableRow) => tableRow.dataset.rowKey));
  shell.page.remove();
  return { headHeight, heights, clippedKeys };
};

const nonEmpty = (pages) => (pages.length > 0 ? pages : [[]]);

export const renderPrintDocument = ({ root, model, options }) => {
  root.replaceChildren();
  const size = pageSizeOf(options);
  const content = contentOf(options);
  const pageStyle = pageStyleOf(size, options.paper);
  root.dataset.paper = options.paper;
  const metrics = readPrintMetrics(root);
  const { rows } = model;

  const restBody = measureBody(
    root,
    pageShell({
      pageStyle,
      top: runningHeader({ model, section: TIMELINE_SECTION }),
      body: null,
      footer: pageFooter({ model, page: 1, total: 1 }),
      section: TIMELINE_SECTION,
    }),
  );
  const layout = timelineLayout({ model, metrics, bodyWidth: restBody.width });
  const showToday = content.timeline && model.today >= layout.scale.start && model.today <= layout.scale.end;
  const firstBody = measureBody(
    root,
    pageShell({
      pageStyle,
      top: masthead({ model, metrics, timeline: content.timeline, showToday }),
      body: null,
      footer: pageFooter({ model, page: 1, total: 1 }),
      section: TIMELINE_SECTION,
    }),
  );

  const bodies = [];
  const clippedKeys = new Set();
  if (content.timeline) {
    const scaleHeight = metrics.scaleBand * BANDS;
    const firstCapacity = firstBody.height - scaleHeight - MEASURE_TOLERANCE;
    const stretch = Math.max(
      1,
      Math.min(metrics.rowStretch, firstCapacity / Math.max(1, rows.length * metrics.rowHeight)),
    );
    const rowMetrics = { ...metrics, rowHeight: metrics.rowHeight * stretch, barInset: metrics.barInset * stretch };
    const pages = nonEmpty(
      paginateRows({
        rows,
        heightOf: () => rowMetrics.rowHeight,
        continuationOf,
        firstCapacity,
        capacity: restBody.height - scaleHeight - MEASURE_TOLERANCE,
      }),
    );
    const globalIndex = new Map(
      rows
        .map((row, position) => [row, position])
        .filter(([row]) => row.kind === 'task')
        .map(([row, position]) => [row.id, position]),
    );
    const rowsById = new Map(rows.filter((row) => row.kind === 'task').map((row) => [row.id, row]));
    for (const entries of pages) {
      bodies.push({
        section: TIMELINE_SECTION,
        body: timelinePage({
          entries,
          layout: { ...layout, metrics: rowMetrics },
          today: model.today,
          globalIndex,
          rowsById,
        }),
      });
    }
  }
  if (content.taskList) {
    const alternateIds = new Set(
      rows
        .filter((row) => row.kind === 'task')
        .filter((row, position) => position % ALTERNATE_EVERY === 1)
        .map((row) => row.id),
    );
    const measured = measureTable({ root, model, options, pageStyle, alternateIds });
    const { headHeight, heights } = measured;
    const startsDocument = bodies.length === 0;
    const pages = nonEmpty(
      paginateRows({
        rows,
        heightOf: (row) => heights.get(rowKeyOf(row)),
        continuationOf,
        firstCapacity: (startsDocument ? firstBody.height : restBody.height) - headHeight - MEASURE_TOLERANCE,
        capacity: restBody.height - headHeight - MEASURE_TOLERANCE,
      }),
    );
    for (const key of measured.clippedKeys) clippedKeys.add(key);
    for (const entries of pages) {
      for (const entry of entries) {
        if (entry.oversize) clippedKeys.add(rowKeyOf(entry.row));
      }
      bodies.push({
        section: TASK_LIST_SECTION,
        body: taskListTable({ entries, notes: options.notes, alternateIds }),
      });
    }
  }

  const total = bodies.length;
  const pages = bodies.map(({ section, body }, position) =>
    pageShell({
      pageStyle,
      top:
        position === 0
          ? masthead({ model, metrics, timeline: content.timeline, showToday })
          : runningHeader({ model, section }),
      body,
      footer: pageFooter({ model, page: position + 1, total }),
      section,
    }).page,
  );
  root.append(...pages);
  return { pages, size, clipped: clippedKeys.size };
};
