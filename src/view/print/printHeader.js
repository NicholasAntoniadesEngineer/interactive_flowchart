import { html, svg } from '../dom.js';
import { formatCount, formatWorkdays } from '../format.js';
import { formatPageNumber, formatPrintDate } from './printFormat.js';
import {
  arrowHead,
  barShape,
  groupSpanShape,
  linkLine,
  milestoneShape,
  pinShape,
  summaryShape,
} from './printShapes.js';

const HALF = 0.5;
const SAMPLE_ROWS_WIDE = 2;
const SAMPLE_PROGRESS = 0;
const RANGE_SEPARATOR = ' – ';
const LEGEND_COLOR = 'currentColor';

const sampleSvg = (metrics, draw) => {
  const width = metrics.rowHeight * SAMPLE_ROWS_WIDE;
  const height = metrics.rowHeight;
  return svg(
    'svg',
    { class: 'print-legend-sample', width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' },
    draw({ width, height, centre: height * HALF, inset: metrics.barInset }),
  );
};

const legendItem = (label, sample) =>
  html('li', { class: 'print-legend-item' }, sample, html('span', { class: 'print-legend-label' }, label));

const groupItems = (phases, metrics) =>
  phases.map((phase) =>
    legendItem(
      phase.name,
      sampleSvg(metrics, ({ width, height, inset }) =>
        barShape({
          x: 0,
          y: inset,
          width,
          height: height - inset - inset,
          color: phase.color,
          critical: false,
          progress: SAMPLE_PROGRESS,
          hatchGap: metrics.hatchGap,
        }),
      ),
    ),
  );

const markerItems = (features, metrics, showToday) =>
  [
    features.critical &&
      legendItem(
        'Critical',
        sampleSvg(metrics, ({ width, height, inset }) =>
          barShape({
            x: 0,
            y: inset,
            width,
            height: height - inset - inset,
            color: LEGEND_COLOR,
            critical: true,
            progress: SAMPLE_PROGRESS,
            hatchGap: metrics.hatchGap,
          }),
        ),
      ),
    features.summary &&
      legendItem(
        'Summary',
        sampleSvg(metrics, ({ width, centre }) =>
          summaryShape({
            x: 0,
            y: centre - metrics.summaryThickness * HALF,
            width,
            thickness: metrics.summaryThickness,
            tick: metrics.summaryTick,
          }),
        ),
      ),
    legendItem(
      'Group span',
      sampleSvg(metrics, ({ width, centre }) =>
        groupSpanShape({ x: 0, y: centre, width, thickness: metrics.groupThickness, color: LEGEND_COLOR }),
      ),
    ),
    features.milestone &&
      legendItem(
        'Milestone',
        sampleSvg(metrics, ({ width, centre }) =>
          milestoneShape({
            cx: width * HALF,
            cy: centre,
            radius: metrics.milestoneRadius,
            color: LEGEND_COLOR,
            critical: false,
          }),
        ),
      ),
    features.pinned &&
      legendItem(
        'Pinned start',
        sampleSvg(metrics, ({ width, height, inset }) => [
          barShape({
            x: width * HALF,
            y: inset,
            width: width * HALF,
            height: height - inset - inset,
            color: LEGEND_COLOR,
            critical: false,
            progress: SAMPLE_PROGRESS,
            hatchGap: metrics.hatchGap,
          }),
          pinShape({ x: width * HALF, tipY: inset, size: metrics.pinSize }),
        ]),
      ),
    features.link &&
      legendItem(
        'Dependency',
        sampleSvg(metrics, ({ width, centre }) => [
          linkLine([
            [0, centre],
            [width, centre],
          ]),
          arrowHead({ x: width, y: centre, size: metrics.arrowSize }),
        ]),
      ),
    showToday &&
      legendItem(
        'Today',
        sampleSvg(metrics, ({ width, height }) =>
          svg('line', { class: 'print-today', x1: width * HALF, x2: width * HALF, y1: 0, y2: height }),
        ),
      ),
  ].filter(Boolean);

const fact = (label, value) =>
  html('div', { class: 'print-fact' }, html('dt', null, label), html('dd', null, value));

export const masthead = ({ model, metrics, timeline, showToday }) =>
  html(
    'header',
    { class: 'print-masthead' },
    html('h1', { class: 'print-title' }, model.title),
    html(
      'dl',
      { class: 'print-facts' },
      fact('Span', `${formatPrintDate(model.projectStart)}${RANGE_SEPARATOR}${formatPrintDate(model.projectFinish)}`),
      fact('Length', formatWorkdays(model.projectWorkdays)),
      fact(
        'Tasks',
        model.hiddenCount > 0
          ? `${model.taskCount} shown, ${model.hiddenCount} done hidden`
          : formatCount(model.taskCount, 'task', 'tasks'),
      ),
      fact('Status', model.statusLabel),
      fact('Printed', formatPrintDate(model.printedDay)),
    ),
    timeline
      ? html(
          'ul',
          { class: 'print-legend', 'aria-label': 'Legend' },
          groupItems(model.phases, metrics),
          markerItems(model.features, metrics, showToday),
        )
      : null,
  );

export const runningHeader = ({ model, section }) =>
  html(
    'header',
    { class: 'print-running' },
    html('span', { class: 'print-running-title' }, model.title),
    html('span', { class: 'print-running-section' }, section),
  );

export const pageFooter = ({ model, page, total }) =>
  html(
    'footer',
    { class: 'print-footer' },
    html('span', null, `${model.title} · Printed ${formatPrintDate(model.printedDay)}`),
    html('span', { class: 'print-page-number' }, formatPageNumber(page, total)),
  );
