import { svg } from '../dom.js';

const HALF = 0.5;
const PERCENT = 100;

const groupStyle = (color) => ({ '--group-color': color });

const point = (x, y) => `${x} ${y}`;

export const hatchPath = (x, y, width, height, gap) => {
  const segments = [];
  for (let offset = gap; offset < width + height; offset += gap) {
    const sum = x + y + offset;
    const startX = Math.max(x, sum - (y + height));
    const endX = Math.min(x + width, sum - y);
    if (endX > startX) {
      segments.push(`M${point(startX, sum - startX)}L${point(endX, sum - endX)}`);
    }
  }
  return segments.join('');
};

export const barShape = ({ x, y, width, height, color, critical, progress, hatchGap, title }) =>
  svg(
    'g',
    { class: critical ? 'print-bar is-critical' : 'print-bar', style: groupStyle(color) },
    title ? svg('title', null, title) : null,
    svg('rect', { class: 'print-bar-fill', x, y, width, height }),
    progress > 0
      ? svg('rect', {
          class: 'print-bar-progress',
          x,
          y,
          width: (width * Math.min(progress, PERCENT)) / PERCENT,
          height,
        })
      : null,
    critical ? svg('path', { class: 'print-bar-hatch', d: hatchPath(x, y, width, height, hatchGap) }) : null,
    svg('rect', { class: 'print-bar-outline', x, y, width, height }),
  );

export const milestoneShape = ({ cx, cy, radius, color, critical }) =>
  svg('path', {
    class: critical ? 'print-milestone is-critical' : 'print-milestone',
    style: groupStyle(color),
    d: `M${point(cx, cy - radius)}L${point(cx + radius, cy)}L${point(cx, cy + radius)}L${point(cx - radius, cy)}Z`,
  });

export const summaryShape = ({ x, y, width, thickness, tick }) => {
  const bottom = y + thickness;
  const reach = Math.min(tick, width * HALF);
  return svg('path', {
    class: 'print-summary',
    d: [
      `M${point(x, y)}`,
      `H${x + width}`,
      `V${bottom + tick}`,
      `L${point(x + width - reach, bottom)}`,
      `H${x + reach}`,
      `L${point(x, bottom + tick)}`,
      'Z',
    ].join(''),
  });
};

export const groupSpanShape = ({ x, y, width, thickness, color }) =>
  svg('rect', {
    class: 'print-group-span',
    style: groupStyle(color),
    x,
    y: y - thickness * HALF,
    width,
    height: thickness,
  });

export const pinShape = ({ x, tipY, size }) =>
  svg('path', {
    class: 'print-pin',
    d: `M${point(x, tipY)}L${point(x + size * HALF, tipY - size)}L${point(x - size * HALF, tipY - size)}Z`,
  });

export const arrowHead = ({ x, y, size }) =>
  svg('path', {
    class: 'print-link-head',
    d: `M${point(x, y)}L${point(x - size, y - size * HALF)}L${point(x - size, y + size * HALF)}Z`,
  });

export const linkLine = (points) =>
  svg('path', {
    class: 'print-link',
    d: points.map(([x, y], position) => `${position === 0 ? 'M' : 'L'}${point(x, y)}`).join(''),
  });
