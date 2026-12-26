import { findTask } from '../../domain/chart.js';
import { addDependency } from '../../domain/chartEdits.js';
import { openContextMenu } from '../contextMenu.js';
import { createChangeReporter, linkTargetIds, taskMenuGroups } from '../taskMenu.js';

const BROWSE = Object.freeze({ kind: 'browse' });
const SELECT = Object.freeze({ kind: 'select' });
const LINK = 'link';
const ESCAPE_KEY = 'Escape';
const CAPTURE = Object.freeze({ capture: true });

const linkMode = (taskId) => Object.freeze({ kind: LINK, taskId });

export const createTouchMode = ({ root, actions, feedback, getViewModel, onChange }) => {
  let current = BROWSE;
  let targets = { chart: null, taskId: null, ids: new Set() };
  const report = createChangeReporter({ getViewModel, feedback });

  const targetsOf = (chart, taskId) => {
    if (targets.chart !== chart || targets.taskId !== taskId) {
      targets = { chart, taskId, ids: linkTargetIds(chart, taskId) };
    }
    return targets.ids;
  };

  const requireTask = (taskId) => {
    const task = findTask(getViewModel().chart, taskId);
    if (!task) throw new RangeError(`Unknown task "${taskId}"`);
    return task;
  };

  const onKey = (keyEvent) => {
    if (keyEvent.key !== ESCAPE_KEY) return;
    keyEvent.preventDefault();
    keyEvent.stopPropagation();
    if (current === SELECT) actions.clearSelection();
    leave();
  };

  const show = (mode) => {
    const wasBrowsing = current === BROWSE;
    current = mode;
    root.dataset.touchMode = mode.kind;
    if (wasBrowsing && mode !== BROWSE) root.addEventListener('keydown', onKey, CAPTURE);
    if (!wasBrowsing && mode === BROWSE) root.removeEventListener('keydown', onKey, CAPTURE);
  };

  const leave = () => {
    if (current === BROWSE) return;
    show(BROWSE);
    onChange();
  };

  const pickLinkTarget = (taskId) => {
    const { chart } = getViewModel();
    const source = findTask(chart, current.taskId);
    if (!source) {
      leave();
      return false;
    }
    if (!targetsOf(chart, source.id).has(taskId)) return true;
    const target = findTask(chart, taskId);
    leave();
    report(
      () => actions.edit('Add link', (draft) => addDependency(draft, source.id, target.id)),
      `${source.name} waits for ${target.name}`,
    );
    return true;
  };

  const touch = Object.freeze({
    mode: () => current,
    pick(taskId) {
      if (current === SELECT) {
        actions.selectTask(taskId, { extend: true });
        return true;
      }
      return current.kind === LINK ? pickLinkTarget(taskId) : false;
    },
    startSelect(taskId) {
      if (taskId !== undefined) requireTask(taskId);
      show(SELECT);
      if (taskId !== undefined) actions.selectTask(taskId);
      else if (getViewModel().selection?.kind !== 'tasks') actions.clearSelection();
      onChange();
    },
    startLink(taskId) {
      requireTask(taskId);
      show(linkMode(taskId));
      onChange();
    },
    cancel: leave,
    isLinkTarget(taskId) {
      if (current.kind !== LINK) return false;
      return targetsOf(getViewModel().chart, current.taskId).has(taskId);
    },
    menu({ taskId, anchor, x, y }) {
      if (current !== BROWSE) return;
      const groups = taskMenuGroups(getViewModel(), taskId, { actions, touch, report });
      openContextMenu({ anchor, x, y, groups });
    },
  });

  show(BROWSE);
  return touch;
};
