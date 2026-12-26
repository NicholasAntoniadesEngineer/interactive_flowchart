import { svg } from './dom.js';

const VIEW_BOX = '0 0 16 16';
const FILL_RULE = 'evenodd';

const filled = (d) => Object.freeze({ d, filled: true });

const STATUS_RING = 'M8 2.25a5.75 5.75 0 1 1 0 11.5a5.75 5.75 0 1 1 0-11.5z';

const ICON_PATHS = Object.freeze({
  plus: ['M8 3.5v9', 'M3.5 8h9'],
  minus: ['M3.5 8h9'],
  newChart: [
    'M9.5 1.75h-5a1 1 0 0 0-1 1v10.5a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V4.75z',
    'M9.5 1.75v3h3',
    'M8 7.5v4',
    'M6 9.5h4',
  ],
  duplicate: [
    'M5.5 6.5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1z',
    'M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2',
  ],
  cut: [
    'M5 10.5a1.75 1.75 0 1 0 0 3.5a1.75 1.75 0 1 0 0-3.5z',
    'M11 10.5a1.75 1.75 0 1 0 0 3.5a1.75 1.75 0 1 0 0-3.5z',
    'M6.1 10.9L11.5 2.5',
    'M9.9 10.9L4.5 2.5',
  ],
  paste: ['M5.5 3h-1a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1h-1', 'M6 2h4v2.5H6z'],
  import: ['M8 2.5v7', 'M5 6.5l3 3 3-3', 'M2.5 10v2.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V10'],
  export: ['M8 9.5v-7', 'M5 5.5l3-3 3 3', 'M2.5 10v2.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V10'],
  print: [
    'M4.5 6V2.5h7V6',
    'M4.5 11.5h-1a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1h-1',
    'M4.5 9.5h7v4h-7z',
  ],
  trash: [
    'M2.5 4.5h11',
    'M6 4.5V3a.5.5 0 0 1 .5-.5h3a.5.5 0 0 1 .5.5v1.5',
    'M4 4.5l.6 8.1a1 1 0 0 0 1 .9h4.8a1 1 0 0 0 1-.9l.6-8.1',
  ],
  revert: ['M2.75 8a5.25 5.25 0 1 0 1.55-3.7', 'M2.75 2.5v3h3'],
  undo: ['M5.5 3.5l-3 3 3 3', 'M2.5 6.5H9a3.5 3.5 0 0 1 0 7H7'],
  redo: ['M10.5 3.5l3 3-3 3', 'M13.5 6.5H7a3.5 3.5 0 0 0 0 7h2'],
  chevron: ['M6 4l4 4-4 4'],
  chevronLeft: ['M10 3L5 8l5 5'],
  chevronRight: ['M6 3l5 5-5 5'],
  disclosure: ['M5 6.5l3 3 3-3'],
  critical: ['M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z'],
  names: [
    'M2.5 4.5h4.5',
    'M9 4.5h2.5',
    'M3.5 8.5h9a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1z',
  ],
  zoomIn: ['M7 2.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9z', 'M10.5 10.5l3 3', 'M5 7h4', 'M7 5v4'],
  zoomOut: ['M7 2.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9z', 'M10.5 10.5l3 3', 'M5 7h4'],
  grid: ['M2.5 5.5h11', 'M2.5 10.5h11', 'M5.5 2.5v11', 'M10.5 2.5v11'],
  group: ['M2.5 3.5h11', 'M5.5 8h8', 'M5.5 12.5h8', 'M2.5 3.5v9h3', 'M2.5 8h3'],
  rowBelow: ['M2.5 4.5h11', 'M8 8v5', 'M5.5 10.5h5'],
  milestone: ['M8 3l5 5-5 5-5-5z'],
  more: [
    'M2.75 8a.75.75 0 1 0 1.5 0a.75.75 0 1 0-1.5 0',
    'M7.25 8a.75.75 0 1 0 1.5 0a.75.75 0 1 0-1.5 0',
    'M11.75 8a.75.75 0 1 0 1.5 0a.75.75 0 1 0-1.5 0',
  ],
  settings: ['M2.5 4.5h6', 'M11.5 4.5h2', 'M2.5 11.5h2', 'M7.5 11.5h6', 'M10 3v3', 'M6 10v3'],
  close: ['M4 4l8 8', 'M12 4l-8 8'],
  remove: ['M5 5l6 6', 'M11 5l-6 6'],
  check: ['M3.5 8.5l3 3 6-7'],
  up: ['M4 10l4-4 4 4'],
  down: ['M4 6l4 4 4-4'],
  moveUp: ['M8 13V3.5', 'M4.5 7L8 3.5 11.5 7'],
  moveDown: ['M8 3v9.5', 'M4.5 9L8 12.5 11.5 9'],
  indent: ['M2.5 3.5h11', 'M7.5 8h6', 'M7.5 12.5h6', 'M2.5 6l2.5 2-2.5 2'],
  outdent: ['M2.5 3.5h11', 'M7.5 8h6', 'M7.5 12.5h6', 'M5 6L2.5 8 5 10'],
  subtask: ['M4 2.5V9a1.5 1.5 0 0 0 1.5 1.5H8.5', 'M11.5 8v5', 'M9 10.5h5'],
  pin: ['M5.5 2.5h5', 'M6.5 2.5v3.75L4.5 9h7l-2-2.75V2.5', 'M8 9v4.5'],
  zoom: ['M2.5 4.5h11', 'M2.5 8h7', 'M2.5 11.5h4'],
  fit: [
    'M2 3.5v9',
    'M14 3.5v9',
    'M4.75 8h6.5',
    'M6.5 6.25L4.75 8 6.5 9.75',
    'M9.5 6.25l1.75 1.75L9.5 9.75',
  ],
  collapseAll: ['M5 3l3 3 3-3', 'M5 13l3-3 3 3'],
  expandAll: ['M5 6l3-3 3 3', 'M5 10l3 3 3-3'],
  today: [
    'M3 5a1.5 1.5 0 0 1 1.5-1.5h7A1.5 1.5 0 0 1 13 5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 12z',
    'M3 6.75h10',
    'M5.75 2v2.5',
    'M10.25 2v2.5',
    filled('M8 8.6a1.4 1.4 0 1 1 0 2.8a1.4 1.4 0 1 1 0-2.8z'),
  ],
  link: [
    'M5.08 13.88L8.88 10.08A2.1 2.1 0 0 0 5.92 7.12L2.12 10.92A2.1 2.1 0 0 0 5.08 13.88z',
    'M10.08 8.88L13.88 5.08A2.1 2.1 0 0 0 10.92 2.12L7.12 5.92A2.1 2.1 0 0 0 10.08 8.88z',
  ],
  statusNotStarted: [STATUS_RING],
  statusInProgress: [STATUS_RING, filled('M8 4.75a3.25 3.25 0 0 1 0 6.5z')],
  statusBlocked: [STATUS_RING, 'M3.93 12.07l8.14-8.14'],
  statusDone: [STATUS_RING, 'M5.25 8.25l1.9 1.9 3.6-4.05'],
  checkCircle: [
    filled(
      'M8 1a7 7 0 1 1 0 14a7 7 0 1 1 0-14zM3.86 8.63L7.04 11.81L12.16 6.08L10.82 4.88L6.96 9.19L5.13 7.36z',
    ),
  ],
  checkCircleEmpty: ['M8 1.8a6.2 6.2 0 1 1 0 12.4a6.2 6.2 0 1 1 0-12.4z'],
  selectTasks: ['M2 4.25l1.25 1.25 2.5-2.75', 'M8 4.5h6', 'M2.5 9.5h3.5v3.5h-3.5z', 'M8 11.25h6'],
});

const STATUS_ICONS = Object.freeze({
  'not-started': 'statusNotStarted',
  'in-progress': 'statusInProgress',
  blocked: 'statusBlocked',
  done: 'statusDone',
});

const asPath = (path) => (typeof path === 'string' ? Object.freeze({ d: path, filled: false }) : path);

const ICONS = new Map(
  Object.entries(ICON_PATHS).map(([name, paths]) => [name, Object.freeze(paths.map(asPath))]),
);

export const hasIcon = (name) => ICONS.has(name);

export const iconPaths = (name) => {
  if (!hasIcon(name)) throw new RangeError(`Unknown icon "${name}"`);
  return ICONS.get(name);
};

export const statusIconName = (status) => {
  if (!Object.hasOwn(STATUS_ICONS, status)) throw new RangeError(`Unknown status "${status}"`);
  return STATUS_ICONS[status];
};

const pathElement = ({ d, filled: isFilled }) =>
  isFilled
    ? svg('path', { d, fill: 'currentColor', stroke: 'none', 'fill-rule': FILL_RULE })
    : svg('path', { d });

export const icon = (name) =>
  svg(
    'svg',
    {
      class: 'icon',
      viewBox: VIEW_BOX,
      'aria-hidden': 'true',
      focusable: 'false',
    },
    iconPaths(name).map(pathElement),
  );
