import { ROUTE_POINTS_MAX } from '../../domain/chart.js';
import { linkRouteOf, resetLinkRoute, setLinkRoute } from '../../domain/chartEdits.js';
import { linkGeometry } from './dependencyModel.js';
import { autoRoute, handleAt, insertRoutePoint, removeRoutePoint } from './dependencyRoute.js';

const routeItems = ({ viewModel, sizes, link, pointer, actions }) => {
  const { predecessorId, successorId } = link;
  const geometry = linkGeometry({ ...viewModel, sizes }, predecessorId, successorId);
  if (!geometry) return [];
  const stored = linkRouteOf(viewModel.chart, predecessorId, successorId);
  const points = stored ?? autoRoute(geometry);
  const handleIndex = stored ? handleAt(geometry, stored, pointer, sizes.routeHandleHit) : null;
  const inserted = handleIndex === null && points.length < ROUTE_POINTS_MAX ? insertRoutePoint(geometry, points, pointer) : null;
  const reset = () => actions.edit('Reset route', (chart) => resetLinkRoute(chart, predecessorId, successorId));
  const removed = handleIndex === null ? null : removeRoutePoint(geometry, stored, handleIndex);
  return [
    handleIndex !== null && {
      id: 'remove-point',
      label: 'Remove bend point',
      icon: 'minus',
      tip: 'Remove this bend point from the line',
      run: removed === null
        ? reset
        : () => actions.edit('Remove bend point', (chart) => setLinkRoute(chart, predecessorId, successorId, removed)),
    },
    inserted && {
      id: 'add-point',
      label: 'Add bend point',
      icon: 'plus',
      tip: 'Add a point here, then drag the line to route it',
      run: () => actions.edit('Add bend point', (chart) => setLinkRoute(chart, predecessorId, successorId, inserted)),
    },
    stored !== null && {
      id: 'reset-route',
      label: 'Reset route',
      icon: 'revert',
      tip: 'Remove every bend point and route the line automatically',
      run: reset,
    },
  ].filter(Boolean);
};

export const linkMenuGroups = ({ viewModel, sizes, link, pointer, actions, removeLink }) => {
  const route = routeItems({ viewModel, sizes, link, pointer, actions });
  const removal = [
    {
      id: 'remove-link',
      label: 'Remove link',
      icon: 'trash',
      tone: 'danger',
      tip: 'Remove this link',
      run: removeLink,
    },
  ];
  return [route, removal].filter((group) => group.length > 0);
};
