export const DETENT_HALF = 'half';
export const DETENT_FULL = 'full';
export const DISMISS = 'dismiss';
export const TAP_SLOP_PX = 6;

const DISMISS_SHARE = 0.75;
const PROJECTION_MS = 160;
const VELOCITY_WINDOW_MS = 80;
const MIN_SAMPLES = 2;

export const toggledDetent = (detent) => (detent === DETENT_FULL ? DETENT_HALF : DETENT_FULL);

export const dragHeight = ({ startHeight, startY, y, full }) =>
  Math.min(full, Math.max(0, startHeight + startY - y));

export const releaseTarget = ({ height, velocity, half, full }) => {
  const projected = height + velocity * PROJECTION_MS;
  if (projected < half * DISMISS_SHARE) return DISMISS;
  return Math.abs(projected - full) < Math.abs(projected - half) ? DETENT_FULL : DETENT_HALF;
};

export const createVelocityTracker = () => {
  let samples = [];
  const recent = (time) => samples.filter((sample) => time - sample.time <= VELOCITY_WINDOW_MS);
  return {
    add(time, height) {
      samples = [...recent(time), { time, height }];
    },
    velocityAt(time) {
      const kept = recent(time);
      if (kept.length < MIN_SAMPLES) return 0;
      const first = kept[0];
      const last = kept.at(-1);
      const elapsed = time - first.time;
      return elapsed > 0 ? (last.height - first.height) / elapsed : 0;
    },
  };
};
