import { html } from '../dom.js';

const BELOW_CLASS = 'timeline-readout--below';

export const createReadout = () =>
  html('div', { class: 'timeline-readout', hidden: true, 'aria-hidden': 'true' });

export const showReadout = (readout, { text, x, row }) => {
  const below = row.index === 0;
  readout.textContent = text;
  readout.classList.toggle(BELOW_CLASS, below);
  readout.style.setProperty('left', `${x}px`);
  readout.style.setProperty('top', `${below ? row.top + row.height : row.top}px`);
  readout.hidden = false;
};

export const hideReadout = (readout) => {
  readout.hidden = true;
};
