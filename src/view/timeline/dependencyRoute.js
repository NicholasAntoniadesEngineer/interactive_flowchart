import { ROUTE_X_LIMIT, ROUTE_Y_LIMIT } from '../../domain/chart.js';

const STUB_MULTIPLE = 2;
const DAY_PRECISION = 100;
const SHARE_PRECISION = 1000;
const START_SHARE = 0;
const END_SHARE = 1;
const HORIZONTAL = 'h';
const VERTICAL = 'v';

export const canBend = ({ fromX, toX, stub }) => toX - fromX >= STUB_MULTIPLE * stub;

const rounded = (value, limit, precision) =>
  Math.round(Math.min(limit, Math.max(-limit, value)) * precision) / precision;

const frameOf = ({ fromX, fromY, toX, toY, stub, dayWidth }) => ({
  xAt: (days) => fromX + days * dayWidth,
  yAt: (share) => fromY + share * (toY - fromY),
  daysAt: (x) => rounded((x - fromX) / dayWidth, ROUTE_X_LIMIT, DAY_PRECISION),
  shareAt: (y) => rounded((y - fromY) / (toY - fromY), ROUTE_Y_LIMIT, SHARE_PRECISION),
  exitX: fromX + stub,
  entryX: toX - stub,
});

export const autoRoute = (geometry) => {
  const frame = frameOf(geometry);
  if (canBend(geometry)) return [{ x: frame.daysAt(frame.exitX), y: END_SHARE }];
  const laneY = geometry.fromY + Math.sign(geometry.toY - geometry.fromY) * geometry.laneOffset;
  return [
    { x: frame.daysAt(frame.exitX), y: frame.shareAt(laneY) },
    { x: frame.daysAt(frame.entryX), y: END_SHARE },
  ];
};

export const routeSegments = (geometry, points) => {
  const frame = frameOf(geometry);
  const segments = [];
  let at = { x: geometry.fromX, y: geometry.fromY };
  let previousY = START_SHARE;
  const push = (to, details) => {
    segments.push({ from: at, to, ...details });
    at = to;
  };
  points.forEach((point, index) => {
    const x = frame.xAt(point.x);
    const rowY = previousY;
    push({ x, y: frame.yAt(rowY) }, {
      axis: HORIZONTAL,
      pointIndex: index === 0 ? null : index - 1,
      insert: { index, point: (pointer) => ({ x: frame.daysAt(pointer.x), y: rowY }) },
    });
    push({ x, y: frame.yAt(point.y) }, {
      axis: VERTICAL,
      pointIndex: index,
      insert: { index, point: (pointer) => ({ x: point.x, y: frame.shareAt(pointer.y) }) },
    });
    previousY = point.y;
  });
  const lastY = previousY;
  push({ x: frame.entryX, y: frame.yAt(lastY) }, {
    axis: HORIZONTAL,
    pointIndex: points.length - 1,
    insert: { index: points.length, point: (pointer) => ({ x: frame.daysAt(pointer.x), y: lastY }) },
  });
  push({ x: frame.entryX, y: geometry.toY }, {
    axis: VERTICAL,
    pointIndex: null,
    insert: { index: points.length, point: (pointer) => ({ x: frame.daysAt(frame.entryX), y: frame.shareAt(pointer.y) }) },
  });
  push({ x: geometry.toX, y: geometry.toY }, { axis: HORIZONTAL, pointIndex: null, insert: null });
  return segments;
};

const hasLength = ({ from, to }) => from.x !== to.x || from.y !== to.y;

const continuesStraight = (previous, segment) =>
  previous?.axis === segment.axis &&
  (segment.axis === HORIZONTAL
    ? Math.sign(previous.to.x - previous.from.x) === Math.sign(segment.to.x - segment.from.x)
    : Math.sign(previous.to.y - previous.from.y) === Math.sign(segment.to.y - segment.from.y));

const mergedRuns = (segments) =>
  segments.reduce((runs, segment) => {
    const previous = runs.at(-1);
    if (continuesStraight(previous, segment)) {
      runs[runs.length - 1] = { ...previous, to: segment.to };
      return runs;
    }
    return [...runs, segment];
  }, []);

export const routeDependency = (geometry, points = null) => {
  const runs = mergedRuns(routeSegments(geometry, points ?? autoRoute(geometry)).filter(hasLength));
  return [
    `M ${geometry.fromX} ${geometry.fromY}`,
    ...runs.map((segment) => (segment.axis === HORIZONTAL ? `H ${segment.to.x}` : `V ${segment.to.y}`)),
  ].join(' ');
};

export const routeHandles = (geometry, points) => {
  const frame = frameOf(geometry);
  return points.map((point) => ({ x: frame.xAt(point.x), y: frame.yAt(point.y) }));
};

const distanceToSegment = ({ from, to }, pointer) => {
  const x = Math.min(Math.max(pointer.x, Math.min(from.x, to.x)), Math.max(from.x, to.x));
  const y = Math.min(Math.max(pointer.y, Math.min(from.y, to.y)), Math.max(from.y, to.y));
  return Math.hypot(pointer.x - x, pointer.y - y);
};

export const segmentAt = (geometry, points, pointer) =>
  routeSegments(geometry, points)
    .filter(hasLength)
    .reduce(
      (best, segment) => {
        const distance = distanceToSegment(segment, pointer);
        return distance < best.distance ? { segment, distance } : best;
      },
      { segment: null, distance: Infinity },
    ).segment;

export const handleAt = (geometry, points, pointer, radius) => {
  const index = routeHandles(geometry, points).findIndex(
    (handle) => Math.hypot(handle.x - pointer.x, handle.y - pointer.y) <= radius,
  );
  return index === -1 ? null : index;
};

export const insertRoutePoint = (geometry, points, pointer) => {
  const segment = segmentAt(geometry, points, pointer);
  if (!segment?.insert) return null;
  const point = segment.insert.point(pointer);
  return [...points.slice(0, segment.insert.index), point, ...points.slice(segment.insert.index)];
};

export const dragSegment = (geometry, points, segment, pointer) => {
  if (segment.pointIndex === null) return points;
  const frame = frameOf(geometry);
  return points.map((point, index) => {
    if (index !== segment.pointIndex) return point;
    return segment.axis === VERTICAL
      ? { x: frame.daysAt(pointer.x), y: point.y }
      : { x: point.x, y: frame.shareAt(pointer.y) };
  });
};

export const dragHandle = (geometry, points, index, pointer) => {
  const frame = frameOf(geometry);
  return points.map((point, position) =>
    position === index ? { x: frame.daysAt(pointer.x), y: frame.shareAt(pointer.y) } : point,
  );
};

const simplifyOnce = (points) => {
  const kept = [];
  let previousY = START_SHARE;
  for (const point of points) {
    const last = kept.at(-1);
    if (last && last.x === point.x) {
      kept[kept.length - 1] = { x: last.x, y: point.y };
    } else if (point.y !== previousY) {
      kept.push(point);
    }
    previousY = kept.at(-1)?.y ?? START_SHARE;
  }
  return kept;
};

export const simplifyRoute = (geometry, points) => {
  let current = points;
  for (let next = simplifyOnce(current); next.length !== current.length; next = simplifyOnce(current)) {
    current = next;
  }
  if (current.length > 0) return current;
  const frame = frameOf(geometry);
  return [{ x: frame.daysAt(frame.entryX), y: END_SHARE }];
};

export const removeRoutePoint = (geometry, points, index) => {
  const remaining = points.filter((_, position) => position !== index);
  return remaining.length === 0 ? null : simplifyRoute(geometry, remaining);
};

const PATH_TOKENS = /[MHV]|-?[\d.]+(?:e-?\d+)?/g;
const MOVE_ARGUMENTS = 2;

export const pathLines = (d) => {
  const lines = { xs: [], ys: [] };
  const tokens = d.match(PATH_TOKENS) ?? [];
  let x = 0;
  let y = 0;
  for (let index = 0; index < tokens.length; index += 1) {
    const command = tokens[index];
    if (command === 'M') {
      x = Number(tokens[index + 1]);
      y = Number(tokens[index + MOVE_ARGUMENTS]);
      index += MOVE_ARGUMENTS;
    } else if (command === 'H') {
      const next = Number(tokens[index + 1]);
      if (next !== x) lines.ys.push(y);
      x = next;
      index += 1;
    } else if (command === 'V') {
      const next = Number(tokens[index + 1]);
      if (next !== y) lines.xs.push(x);
      y = next;
      index += 1;
    }
  }
  return lines;
};

export const snapTo = (value, targets, threshold) => {
  let best = value;
  let bestDistance = threshold;
  for (const target of targets) {
    const distance = Math.abs(target - value);
    if (distance <= bestDistance) {
      best = target;
      bestDistance = distance;
    }
  }
  return best;
};
