import { dayFromIso } from '../../domain/calendar.js';
import { svg } from '../dom.js';
import { STATUS_LABELS } from '../format.js';
import { formatMarkDate, formatTableDate } from './printFormat.js';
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
const BOTH_SIDES = 2;
const BANDS = 2;
const DONE_PERCENT = 100;
const DONE_STATUS = 'done';

const progressOf = (task) => (task.status === DONE_STATUS ? DONE_PERCENT : task.progressPercent);

const describeTask = (row) =>
  `${row.number}. ${row.task.name}: ${formatTableDate(row.span.start)} to ${formatTableDate(row.finishDay)}, ${STATUS_LABELS[row.task.status]}`;

const scaleLayer = ({ scale, metrics, width, height }) => {
  const band = metrics.scaleBand;
  const labelAt = (segment, y, className) =>
    segment.label
      ? svg(
          'text',
          { class: className, x: scale.x(segment.start) + metrics.scaleInset, y: y + band * HALF },
          segment.label,
        )
      : null;
  return svg(
    'g',
    { class: 'print-scale' },
    svg('rect', { class: 'print-scale-fill', x: 0, y: 0, width, height: band * BANDS }),
    scale.minors.map((segment) =>
      svg('line', {
        class: 'print-grid-minor',
        x1: scale.x(segment.start),
        x2: scale.x(segment.start),
        y1: band,
        y2: height,
      }),
    ),
    scale.majors.map((segment) =>
      svg('line', {
        class: 'print-grid-major',
        x1: scale.x(segment.start),
        x2: scale.x(segment.start),
        y1: 0,
        y2: height,
      }),
    ),
    svg('line', { class: 'print-scale-rule', x1: 0, x2: width, y1: band, y2: band }),
    svg('line', { class: 'print-scale-edge', x1: 0, x2: width, y1: band * BANDS, y2: band * BANDS }),
    scale.majors.map((segment) => labelAt(segment, 0, 'print-scale-major')),
    scale.minors.map((segment) => labelAt(segment, band, 'print-scale-minor')),
  );
};

const groupRow = ({ entry, top, scale, metrics, width }) => {
  const { row } = entry;
  const centre = top + metrics.rowHeight * HALF;
  return svg(
    'g',
    { class: 'print-group-row' },
    svg('rect', {
      class: 'print-group-band',
      style: { '--group-color': row.phase.color },
      x: 0,
      y: top,
      width,
      height: metrics.rowHeight,
    }),
    row.span
      ? groupSpanShape({
          x: scale.x(row.span.start),
          y: centre,
          width: scale.x(row.span.end) - scale.x(row.span.start),
          thickness: metrics.groupThickness,
          color: row.phase.color,
        })
      : null,
  );
};

const taskRow = ({ entry, top, scale, metrics }) => {
  const { row } = entry;
  const { task, span } = row;
  const centre = top + metrics.rowHeight * HALF;
  const barTop = top + metrics.barInset;
  const barHeight = metrics.rowHeight - metrics.barInset * BOTH_SIDES;
  const critical = !row.summary && span.critical;
  const startX = scale.x(span.start);
  const pin = task.startNoEarlierThan
    ? pinShape({ x: scale.x(dayFromIso(task.startNoEarlierThan)), tipY: barTop, size: metrics.pinSize })
    : null;
  if (row.milestone) {
    return svg(
      'g',
      { class: 'print-task-row' },
      svg('title', null, describeTask(row)),
      milestoneShape({
        cx: startX,
        cy: centre,
        radius: metrics.milestoneRadius,
        color: row.phase.color,
        critical,
      }),
      svg(
        'text',
        { class: 'print-mark-label', x: startX + metrics.milestoneRadius + metrics.markOffset, y: centre },
        formatMarkDate(span.start),
      ),
      pin,
    );
  }
  const width = scale.x(span.end) - startX;
  if (row.summary) {
    return svg(
      'g',
      { class: 'print-task-row' },
      svg('title', null, describeTask(row)),
      summaryShape({
        x: startX,
        y: centre - metrics.summaryThickness * HALF,
        width,
        thickness: metrics.summaryThickness,
        tick: metrics.summaryTick,
      }),
      pin,
    );
  }
  return svg(
    'g',
    { class: 'print-task-row' },
    barShape({
      x: startX,
      y: barTop,
      width,
      height: barHeight,
      color: row.phase.color,
      critical,
      progress: progressOf(task),
      hatchGap: metrics.hatchGap,
      title: describeTask(row),
    }),
    pin,
  );
};

const endpointX = (row, scale, metrics, side) => {
  const day = side === 'end' ? row.span.end : row.span.start;
  if (!row.milestone) return scale.x(day);
  const offset = side === 'end' ? metrics.milestoneRadius : -metrics.milestoneRadius;
  return scale.x(row.span.start) + offset;
};

const routeLink = ({ from, to, gap, rowHeight }) => {
  const [fromX, fromY] = from;
  const [toX, toY] = to;
  if (toX - fromX >= gap * BOTH_SIDES) {
    const turnX = fromX + gap;
    return [from, [turnX, fromY], [turnX, toY], to];
  }
  const between = toY > fromY ? toY - rowHeight * HALF : toY + rowHeight * HALF;
  return [
    from,
    [fromX + gap, fromY],
    [fromX + gap, between],
    [toX - gap, between],
    [toX - gap, toY],
    to,
  ];
};

const routeFromEdge = ({ fromX, edgeY, to, gap }) => {
  const [toX, toY] = to;
  const laneX = toX - fromX >= gap ? fromX : toX - gap;
  return [[laneX, edgeY], [laneX, toY], to];
};

const linkLayer = ({ entries, rowTops, scale, metrics, globalIndex, rowsById, rowsTop, rowsBottom }) => {
  const onPage = new Map(
    entries
      .map((entry, position) => [entry, rowTops[position]])
      .filter(([entry]) => entry.row.kind === 'task' && !entry.continued)
      .map(([entry, top]) => [entry.row.id, top + metrics.rowHeight * HALF]),
  );
  const pageIndices = [...onPage.keys()].map((id) => globalIndex.get(id));
  const firstIndex = Math.min(...pageIndices);
  const paths = [];
  for (const [successorId, toY] of onPage) {
    const successor = rowsById.get(successorId);
    for (const predecessorId of successor.task.dependsOn) {
      const predecessor = rowsById.get(predecessorId);
      if (!predecessor) continue;
      const to = [endpointX(successor, scale, metrics, 'start'), toY];
      const fromX = endpointX(predecessor, scale, metrics, 'end');
      const points = onPage.has(predecessorId)
        ? routeLink({ from: [fromX, onPage.get(predecessorId)], to, gap: metrics.linkGap, rowHeight: metrics.rowHeight })
        : routeFromEdge({
            fromX,
            edgeY: globalIndex.get(predecessorId) < firstIndex ? rowsTop : rowsBottom,
            to,
            gap: metrics.linkGap,
          });
      paths.push(linkLine(points), arrowHead({ x: to[0], y: to[1], size: metrics.arrowSize }));
    }
  }
  return svg('g', { class: 'print-links' }, paths);
};

const todayLayer = ({ today, scale, top, bottom }) =>
  today >= scale.start && today <= scale.end
    ? svg('line', { class: 'print-today', x1: scale.x(today), x2: scale.x(today), y1: top, y2: bottom })
    : null;

export const timelineChart = ({ entries, scale, metrics, width, today, globalIndex, rowsById }) => {
  const rowsTop = metrics.scaleBand * BANDS;
  const rowTops = entries.map((entry, position) => rowsTop + position * metrics.rowHeight);
  const height = rowsTop + entries.length * metrics.rowHeight;
  return svg(
    'svg',
    {
      class: 'print-chart',
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': 'Timeline',
    },
    entries.map((entry, position) =>
      entry.row.kind === 'phase'
        ? groupRow({ entry, top: rowTops[position], scale, metrics, width })
        : null,
    ),
    scaleLayer({ scale, metrics, width, height }),
    entries.map((entry, position) =>
      svg('line', {
        class: 'print-row-rule',
        x1: 0,
        x2: width,
        y1: rowTops[position] + metrics.rowHeight,
        y2: rowTops[position] + metrics.rowHeight,
      }),
    ),
    todayLayer({ today, scale, top: rowsTop, bottom: height }),
    linkLayer({ entries, rowTops, scale, metrics, globalIndex, rowsById, rowsTop, rowsBottom: height }),
    entries.map((entry, position) =>
      entry.row.kind === 'task' ? taskRow({ entry, top: rowTops[position], scale, metrics }) : null,
    ),
  );
};
