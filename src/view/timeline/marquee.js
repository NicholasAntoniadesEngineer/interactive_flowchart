import { taskGeometry } from './barGeometry.js';

const clamp = (value, limit) => Math.min(Math.max(value, 0), limit);

export const clampPoint = (point, bounds) =>
  Object.freeze({ x: clamp(point.x, bounds.width), y: clamp(point.y, bounds.height) });

export const marqueeRect = (from, to) =>
  Object.freeze({
    left: Math.min(from.x, to.x),
    right: Math.max(from.x, to.x),
    top: Math.min(from.y, to.y),
    bottom: Math.max(from.y, to.y),
  });

export const taskBoxes = ({ rows, schedule, scale, sizes }) =>
  rows
    .filter((row) => row.kind === 'task')
    .map((row) => {
      const geometry = taskGeometry({
        task: row.task,
        span: schedule.tasks.get(row.id),
        row,
        scale,
        sizes,
      });
      return {
        id: row.id,
        left: geometry.left,
        right: geometry.right,
        top: geometry.top,
        bottom: geometry.top + geometry.height,
      };
    });

const overlaps = (rect, box) =>
  box.left <= rect.right && box.right >= rect.left && box.top <= rect.bottom && box.bottom >= rect.top;

export const idsInRect = (rect, boxes) => boxes.filter((box) => overlaps(rect, box)).map((box) => box.id);
