import { dayFromIso } from '../../domain/calendar.js';
import { PROGRESS_MAX } from '../../domain/chart.js';
import { svg } from '../dom.js';
import { barPalette } from './barColors.js';
import {
  bracketPath,
  compactHandleBox,
  diamondPath,
  gripBox,
  half,
  hitBox,
  isResizable,
  labelPlacement,
  regularHandleBox,
  taskGeometry,
  taskSummaryGeometry,
} from './barGeometry.js';
import { describeTask, taskTip } from './taskDescription.js';
import { HATCH_ID, markerUrl } from './timelineDefs.js';

export const TASK_FOCUS_PREFIX = 'task:';

const CHECK_ELBOW_RATIO = 0.38;
const CHECK_DROP_RATIO = 0.36;
const CHECK_RISE_RATIO = 0.4;
const CHECK_ROOM_RATIO = 2;

const roundedRect = (className, geometry, inset, radius) =>
  svg('rect', {
    class: className,
    x: geometry.left - inset,
    y: geometry.top - inset,
    width: geometry.width + inset + inset,
    height: geometry.height + inset + inset,
    rx: radius + inset,
  });

const checkPath = (geometry, sizes) => {
  const size = sizes.checkSize;
  const startX = geometry.right - sizes.labelInset - size;
  const centerY = geometry.centerY;
  return svg('path', {
    class: 'timeline-bar-check',
    d: [
      `M ${startX} ${centerY}`,
      `L ${startX + size * CHECK_ELBOW_RATIO} ${centerY + size * CHECK_DROP_RATIO}`,
      `L ${startX + size} ${centerY - size * CHECK_RISE_RATIO}`,
    ].join(' '),
  });
};

const checkRoom = (task, geometry, sizes) =>
  task.status === 'done' && geometry.width > sizes.checkSize * CHECK_ROOM_RATIO + sizes.labelInset
    ? sizes.checkSize + sizes.labelInset
    : 0;

const barShapes = ({ task, geometry, sizes, critical, room }) => {
  const radius = sizes.barRadius;
  const progressWidth = (geometry.width * task.progressPercent) / PROGRESS_MAX;
  return [
    roundedRect('timeline-bar-halo', geometry, sizes.haloInset, radius),
    critical && roundedRect('timeline-bar-critical', geometry, sizes.criticalInset, radius),
    roundedRect('timeline-bar-track', geometry, 0, radius),
    task.status !== 'done' &&
      progressWidth > 0 &&
      svg('rect', {
        class: 'timeline-bar-progress',
        x: geometry.left,
        y: geometry.top,
        width: progressWidth,
        height: geometry.height,
        rx: radius,
      }),
    task.status === 'blocked' &&
      svg('rect', {
        class: 'timeline-bar-hatch',
        x: geometry.left,
        y: geometry.top,
        width: geometry.width,
        height: geometry.height,
        rx: radius,
        fill: markerUrl(HATCH_ID),
      }),
    room > 0 && checkPath(geometry, sizes),
  ];
};

const milestoneShapes = ({ task, geometry, sizes, critical }) => {
  const { centerX, centerY, radius } = geometry;
  return [
    svg('path', {
      class: 'timeline-bar-halo',
      d: diamondPath(centerX, centerY, radius + sizes.haloInset),
    }),
    critical &&
      svg('path', {
        class: 'timeline-bar-critical',
        d: diamondPath(centerX, centerY, radius + sizes.criticalInset),
      }),
    svg('path', { class: 'timeline-bar-track', d: diamondPath(centerX, centerY, radius) }),
    task.status === 'blocked' &&
      svg('path', {
        class: 'timeline-bar-hatch',
        d: diamondPath(centerX, centerY, radius),
        fill: markerUrl(HATCH_ID),
      }),
  ];
};

const pinMarker = (task, geometry, scale, sizes) => {
  if (!task.startNoEarlierThan) return null;
  const x = scale.x(dayFromIso(task.startNoEarlierThan));
  const tip = geometry.top - sizes.criticalInset;
  const base = tip - sizes.pinSize;
  const spread = half(sizes.pinSize);
  return svg('path', {
    class: 'timeline-pin',
    d: `M ${x - spread} ${base} L ${x + spread} ${base} L ${x} ${tip} Z`,
  });
};

const barLabel = (task, geometry, sizes, basePixels, room) => {
  const placement = labelPlacement({ text: task.name, geometry, sizes, basePixels, reserve: room });
  return svg(
    'text',
    {
      class: placement.inside
        ? 'timeline-bar-label timeline-bar-label--inside'
        : 'timeline-bar-label timeline-bar-label--outside',
      x: placement.x,
      y: geometry.centerY,
    },
    task.name,
  );
};

const boxRect = (className, box, extra = {}) =>
  svg('rect', { class: className, x: box.x, y: box.y, width: box.width, height: box.height, ...extra });

const resizeHandle = (box) =>
  boxRect('timeline-bar-resize', box, { dataset: { handle: 'resize', tip: 'Drag to change the duration' } });

export const barHandle = ({ geometry, span, row, sizes, layout, selected }) => {
  if (!isResizable(geometry, span)) return null;
  if (!layout.compact) return regularHandleBox({ geometry, sizes });
  return selected ? compactHandleBox({ geometry, row, width: layout.touchTarget }) : null;
};

const grip = (geometry, sizes) => {
  const box = gripBox({ geometry, sizes });
  return boxRect('timeline-bar-grip', box, { rx: half(box.width) });
};

const linkHandle = (geometry, sizes) => {
  const centerX = geometry.right + sizes.linkOffset;
  return svg(
    'g',
    { class: 'timeline-bar-link', dataset: { handle: 'link', tip: 'Drag to another task to link it' } },
    svg('circle', { class: 'timeline-bar-link-hit', cx: centerX, cy: geometry.centerY, r: sizes.linkHit }),
    svg('circle', { class: 'timeline-bar-link-dot', cx: centerX, cy: geometry.centerY, r: sizes.linkDot }),
  );
};

const barClasses = ({ task, geometry, critical, selected, summary, ink, muted }) =>
  [
    'timeline-bar',
    summary ? 'timeline-bar--summary' : `timeline-bar--${task.status}`,
    `timeline-bar--ink-${ink}`,
    geometry.point && !summary && 'timeline-bar--milestone',
    critical && 'timeline-bar--critical',
    selected && 'timeline-bar--selected',
    muted && 'timeline-bar--muted',
  ]
    .filter(Boolean)
    .join(' ');

const summaryShapes = ({ geometry, sizes, layout }) => [
  roundedRect('timeline-bar-halo', geometry, sizes.haloInset, sizes.barRadius),
  !layout.compact && roundedRect('timeline-bar-hit', geometry, 0, sizes.barRadius),
  svg('path', {
    class: 'timeline-bar-summary',
    d: bracketPath(taskSummaryGeometry({ geometry, sizes })),
  }),
];

const shapesFor = (shapes) => {
  if (shapes.summary) return summaryShapes(shapes);
  return shapes.geometry.point ? milestoneShapes(shapes) : barShapes(shapes);
};

const renderBar = (row, viewModel, sizes, { layout, muted }) => {
  const { task, phase } = row;
  const { scale, schedule, selectedTaskIds, showCritical, metrics } = viewModel;
  const span = schedule.tasks.get(task.id);
  const summary = span.summary;
  const geometry = taskGeometry({ task, span, row, scale, sizes });
  const critical = showCritical && span.critical && !summary;
  const selected = selectedTaskIds.has(task.id);
  const room = geometry.point || summary ? 0 : checkRoom(task, geometry, sizes);
  const palette = barPalette(phase.color);
  const shapes = { task, geometry, sizes, layout, critical, room, summary };
  const handle = barHandle({ geometry, span, row, sizes, layout, selected });
  return svg(
    'g',
    {
      class: barClasses({ task, geometry, critical, selected, summary, ink: palette.ink, muted: muted(task.id) }),
      style: { '--phase-color': phase.color, '--phase-progress': palette.progress },
      tabindex: 0,
      role: 'button',
      'aria-label': describeTask({ task, span, calendar: schedule.calendar, critical }),
      'aria-pressed': selected ? 'true' : 'false',
      dataset: {
        taskId: task.id,
        focusKey: `${TASK_FOCUS_PREFIX}${task.id}`,
        tip: taskTip({ task, span, calendar: schedule.calendar }),
      },
    },
    layout.compact && boxRect('timeline-bar-hit', hitBox({ geometry, row, minimum: layout.touchTarget })),
    svg(
      'g',
      { class: 'timeline-bar-body' },
      shapesFor(shapes),
      pinMarker(task, geometry, scale, sizes),
      handle && layout.compact && grip(geometry, sizes),
    ),
    !layout.compact && barLabel(task, geometry, sizes, metrics.basePixels, summary ? geometry.width : room),
    handle && resizeHandle(handle),
    !layout.compact && linkHandle(geometry, sizes),
  );
};

export const renderTaskBars = (viewModel, sizes, { layout, muted }) =>
  svg(
    'g',
    { class: 'timeline-bars' },
    viewModel.rows
      .filter((row) => row.kind === 'task')
      .map((row) => renderBar(row, viewModel, sizes, { layout, muted })),
  );
