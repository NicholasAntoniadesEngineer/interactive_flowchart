import { buildRows } from '../timeline/rowLayout.js';

const NOTHING_COLLAPSED = new Set();
const ROW_UNIT = 1;

const lastSelectedTaskId = (chart, selectedTaskIds) =>
  buildRows(chart, NOTHING_COLLAPSED, ROW_UNIT)
    .filter((row) => row.kind === 'task' && selectedTaskIds.has(row.id))
    .at(-1).id;

const placementOf = ({ chart, selectedTaskIds, selectedPhase }) => {
  if (selectedTaskIds.size > 0) return { afterTaskId: lastSelectedTaskId(chart, selectedTaskIds) };
  if (selectedPhase) return { phaseId: selectedPhase.id };
  const lastPhase = chart.phases.at(-1);
  return lastPhase ? { phaseId: lastPhase.id } : {};
};

export const phonePlacement = (viewModel) => Object.freeze({ ...placementOf(viewModel), select: true });
