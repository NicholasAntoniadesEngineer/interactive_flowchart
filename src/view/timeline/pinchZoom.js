const START = 'gesturestart';
const CHANGE = 'gesturechange';
const END = 'gestureend';

const centerOf = (gestureEvent) => {
  const { clientX, clientY } = gestureEvent;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
    throw new TypeError('A pinch gesture needs a client point');
  }
  return { x: clientX, y: clientY };
};

export const installPinch = ({ hosts, enabled, onStart, onChange, onEnd }) => {
  let target = null;

  const release = () => {
    target.removeEventListener(CHANGE, change);
    target.removeEventListener(END, end);
    target = null;
  };

  const change = (gestureEvent) => {
    gestureEvent.preventDefault();
    onChange(gestureEvent.scale);
  };

  const end = (gestureEvent) => {
    gestureEvent.preventDefault();
    release();
    onEnd(gestureEvent.scale);
  };

  const start = (gestureEvent) => {
    if (target !== null || !enabled()) return;
    const center = centerOf(gestureEvent);
    gestureEvent.preventDefault();
    target = gestureEvent.target;
    target.addEventListener(CHANGE, change);
    target.addEventListener(END, end);
    onStart(center);
  };

  for (const host of hosts) host.addEventListener(START, start);
};
