import { half } from './barGeometry.js';
import { segmentsOf } from './timeUnits.js';

const boundariesOf = (unitName, scale) =>
  segmentsOf(unitName, scale.start, scale.end)
    .map((segment) => segment.unitStart)
    .filter((day) => day > scale.start);

export const gridLines = (scale) => {
  const major = new Set(boundariesOf(scale.level.majorUnit, scale));
  const minor = boundariesOf(scale.level.minorUnit, scale).filter((day) => !major.has(day));
  return [
    ...minor.map((day) => ({ x: scale.x(day), major: false })),
    ...[...major].map((day) => ({ x: scale.x(day), major: true })),
  ];
};

export const todayOffset = (scale, today) => scale.x(today) + half(scale.level.pixelsPerDay);
