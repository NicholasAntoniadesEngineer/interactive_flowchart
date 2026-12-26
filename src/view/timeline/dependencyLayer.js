import { svg } from '../dom.js';
import { dependencyLinks, linkLayers } from './dependencyModel.js';
import { ARROW_ID, CRITICAL_ARROW_ID, markerUrl } from './timelineDefs.js';

export const LINK_FOCUS_PREFIX = 'link:';

const renderLink = (link, sizes) =>
  svg(
    'g',
    {
      class: [
        'timeline-link',
        link.critical ? 'timeline-link--critical' : null,
        link.custom ? 'timeline-link--custom' : null,
      ]
        .filter(Boolean)
        .join(' '),
      tabindex: 0,
      role: 'button',
      'aria-label': `Link from ${link.predecessorName} to ${link.successorName}`,
      dataset: {
        tip: `Link from ${link.predecessorName} to ${link.successorName}. Drag a line or point to move it, right-click or hold for bend points (Delete removes the link)`,
        predecessorId: link.predecessorId,
        successorId: link.successorId,
        focusKey: `${LINK_FOCUS_PREFIX}${link.key}`,
      },
    },
    svg('path', { class: 'timeline-link-hit', d: link.path, 'stroke-width': sizes.arrowHit }),
    svg('path', {
      class: 'timeline-link-path',
      d: link.path,
      'marker-end': markerUrl(link.critical ? CRITICAL_ARROW_ID : ARROW_ID),
    }),
    link.handles.map((handle, index) =>
      svg('circle', {
        class: 'timeline-link-handle',
        cx: handle.x,
        cy: handle.y,
        r: sizes.routeHandle,
        dataset: { pointIndex: String(index) },
      }),
    ),
  );

const linkGroup = (className, links, sizes) =>
  svg(
    'g',
    { class: className },
    links.map((link) => renderLink(link, sizes)),
  );

export const renderDependencies = (viewModel, sizes, layout) => {
  const links = dependencyLinks({
    chart: viewModel.chart,
    rows: viewModel.rows,
    schedule: viewModel.schedule,
    scale: viewModel.scale,
    sizes,
    showCritical: viewModel.showCritical,
  });
  const layers = linkLayers(links, { compact: layout.compact, focusIds: viewModel.selectedTaskIds });
  return Object.freeze({
    under: linkGroup('timeline-links', layers.under, sizes),
    over: layers.over.length > 0 ? linkGroup('timeline-links timeline-links--focus', layers.over, sizes) : null,
  });
};
