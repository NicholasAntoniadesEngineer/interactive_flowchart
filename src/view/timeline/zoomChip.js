import { openContextMenu } from '../contextMenu.js';
import { html } from '../dom.js';
import { icon } from '../icons.js';
import { ZOOM_LEVELS, zoomLevel } from './timeScale.js';

const CHIP_TIP = 'Change the time scale';
const FIT_TIP = 'Fit the whole chart in the timeline';

const levelTip = (level) => `Show ${level.label.toLowerCase()}`;

export const zoomMenuGroups = ({ zoomId, zoomTo, fit }) => [
  ZOOM_LEVELS.map((level) => ({
    id: level.id,
    label: level.label,
    tip: levelTip(level),
    checked: level.id === zoomId,
    run: () => zoomTo(level.id),
  })),
  [{ id: 'fit', label: 'Fit', icon: 'fit', tip: FIT_TIP, run: fit }],
];

export const renderZoomChip = ({ zoomId, zoomTo, fit }) => {
  const { label } = zoomLevel(zoomId);
  return html(
    'button',
    {
      type: 'button',
      class: 'zoom-chip',
      'aria-haspopup': 'menu',
      'aria-label': `Time scale: ${label}`,
      'data-tip': CHIP_TIP,
      onClick: (clickEvent) =>
        openContextMenu({ anchor: clickEvent.currentTarget, groups: zoomMenuGroups({ zoomId, zoomTo, fit }) }),
    },
    html('span', { class: 'zoom-chip-face' }, html('span', { class: 'zoom-chip-label' }, label), icon('disclosure')),
  );
};
