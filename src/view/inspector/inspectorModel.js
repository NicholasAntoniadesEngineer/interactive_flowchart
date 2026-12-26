import { dayFromIso, isIsoDate } from '../../domain/calendar.js';
import {
  createPhase,
  findPhase,
  MAX_DURATION,
  MILESTONE_DURATION,
  nextPhaseColor,
} from '../../domain/chart.js';
import { addPhase, MOVE_DOWN, MOVE_UP, moveTarget } from '../../domain/chartEdits.js';
import { updateTasks } from '../../domain/bulkEdits.js';
import { canDependOn } from '../../domain/dependencyGraph.js';
import { indexTasks } from '../../domain/hierarchy.js';

export const REQUIRED_MESSAGE = 'Required';
export const SHORTEST_STEP = 1;
const DATE_MESSAGE = 'Invalid date';
const wholeNumberMessage = (minimum, maximum) => `Whole number ${minimum}–${maximum}`;

const finishDayOf = (calendar, span) =>
  span.end > span.start ? calendar.lastWorkdayBefore(span.end) : span.start;

export const parseRequiredText = (raw) => {
  const value = raw.trim();
  return value === '' ? { error: REQUIRED_MESSAGE } : { value };
};

export const parseOptionalText = (raw) => ({ value: raw.trim() });

export const parseFreeText = (raw) => ({ value: raw });

export const parseWholeNumber = (raw, minimum, maximum) => {
  const text = raw.trim();
  const value = Number(text);
  if (text === '' || !Number.isInteger(value) || value < minimum || value > maximum) {
    return { error: wholeNumberMessage(minimum, maximum) };
  }
  return { value };
};

export const parseRequiredDate = (raw) =>
  isIsoDate(raw) ? { value: raw } : { error: raw === '' ? REQUIRED_MESSAGE : DATE_MESSAGE };

export const parseOptionalDate = (raw) =>
  raw === '' ? { value: null } : isIsoDate(raw) ? { value: raw } : { error: DATE_MESSAGE };

export const parsePinDate = (pinned) => (raw) =>
  raw === '' && !pinned ? { error: REQUIRED_MESSAGE } : parseOptionalDate(raw);

const sameName = (left, right) => left.toLocaleLowerCase() === right.toLocaleLowerCase();

export const findPhaseByName = (chart, name) =>
  chart.phases.find((phase) => sameName(phase.name, name.trim())) ?? null;

export const moveTasksToGroup = (taskIds, name) => (chart) => {
  const existing = findPhaseByName(chart, name);
  if (existing) return updateTasks(chart, taskIds, { phaseId: existing.id });
  const phase = createPhase({ name: name.trim(), color: nextPhaseColor(chart) });
  return updateTasks(addPhase(chart, phase), taskIds, { phaseId: phase.id });
};

export const distinctOwners = (chart) =>
  [...new Set(chart.tasks.map((task) => task.owner.trim()).filter((owner) => owner !== ''))].sort(
    (left, right) => left.localeCompare(right),
  );

export const dependencyCandidates = (chart, taskId) =>
  chart.phases
    .map((phase) => ({
      phase,
      tasks: chart.tasks.filter(
        (candidate) =>
          candidate.phaseId === phase.id && canDependOn(chart.tasks, taskId, candidate.id),
      ),
    }))
    .filter((group) => group.tasks.length > 0);

const movementOf = (index, count) => ({
  canMoveUp: index > 0,
  canMoveDown: index >= 0 && index < count - 1,
});

const siblingsOf = (chart, task) =>
  chart.tasks.filter(
    (candidate) => candidate.phaseId === task?.phaseId && candidate.parentId === task?.parentId,
  );

export const taskMovement = (chart, taskId) => ({
  canMoveUp: moveTarget(chart, taskId, MOVE_UP) !== null,
  canMoveDown: moveTarget(chart, taskId, MOVE_DOWN) !== null,
});

export const phaseMovement = (chart, phaseId) =>
  movementOf(
    chart.phases.findIndex((phase) => phase.id === phaseId),
    chart.phases.length,
  );

export const nestingOf = (chart, taskId) => {
  const index = indexTasks(chart.tasks);
  const task = index.byId.get(taskId);
  const siblings = siblingsOf(chart, task);
  return {
    parent: task.parentId ? (index.byId.get(task.parentId) ?? null) : null,
    phase: findPhase(chart, task.phaseId) ?? null,
    children: index.childIdsOf(taskId).map((childId) => index.byId.get(childId)),
    canIndent: siblings.indexOf(task) > 0,
    canOutdent: task.parentId !== null,
  };
};

const heldSource = (start, schedule, parentPinSets, hasLinks) => {
  if (parentPinSets) return 'pinned-parent';
  return hasLinks && start > schedule.projectStart ? 'pinned-links' : 'pinned-project';
};

export const startSource = (chart, schedule, taskId) => {
  const index = indexTasks(chart.tasks);
  const task = index.byId.get(taskId);
  const start = schedule.tasks.get(taskId).start;
  const ancestors = index.ancestorIdsOf(taskId).map((id) => index.byId.get(id));
  const snappedPin = (owner) => schedule.calendar.snapForward(dayFromIso(owner.startNoEarlierThan));
  const parentPinSets = ancestors.some(
    (owner) => owner.startNoEarlierThan && snappedPin(owner) >= start,
  );
  const hasLinks = [task, ...ancestors].some((owner) => owner.dependsOn.length > 0);
  if (task.startNoEarlierThan) {
    return snappedPin(task) >= start ? 'pinned' : heldSource(start, schedule, parentPinSets, hasLinks);
  }
  if (parentPinSets) return 'parent';
  return hasLinks ? 'links' : 'project';
};

export const taskTiming = (task, schedule) => {
  const span = schedule.tasks.get(task.id);
  const pointInTime = !span.summary && (task.milestone || task.durationDays === MILESTONE_DURATION);
  return {
    start: span.start,
    finish: pointInTime ? span.start : finishDayOf(schedule.calendar, span),
    workdays: schedule.calendar.workdaysBetween(span.start, span.end),
    slack: span.slack,
    critical: span.critical,
    summary: span.summary,
  };
};

export const outermostIds = (chart, taskIds) => {
  const index = indexTasks(chart.tasks);
  const chosen = new Set(taskIds);
  return taskIds.filter((taskId) => !index.ancestorIdsOf(taskId).some((id) => chosen.has(id)));
};

export const sharedValue = (items, read) => {
  const values = new Set(items.map(read));
  return values.size === 1 ? { mixed: false, value: [...values][0] } : { mixed: true, value: null };
};

export const selectionSummary = (tasks, schedule) => {
  const spans = tasks.map((task) => schedule.tasks.get(task.id));
  const start = Math.min(...spans.map((span) => span.start));
  const end = Math.max(...spans.map((span) => span.end));
  return {
    count: tasks.length,
    start,
    finish: finishDayOf(schedule.calendar, { start, end }),
    workdays: schedule.calendar.workdaysBetween(start, end),
    pinnedCount: tasks.filter((task) => task.startNoEarlierThan).length,
  };
};

export const phaseSummary = (chart, schedule, phaseId) => {
  const span = schedule.phases.get(phaseId) ?? null;
  return {
    taskCount: chart.tasks.filter((task) => task.phaseId === phaseId).length,
    span: span ? { start: span.start, finish: finishDayOf(schedule.calendar, span) } : null,
  };
};

export const projectSummary = (chart, schedule) => {
  const spans = [...schedule.tasks.values()].filter((span) => !span.summary);
  return {
    taskCount: chart.tasks.length,
    milestoneCount: chart.tasks.filter((task) => task.milestone).length,
    criticalCount: spans.filter((span) => span.critical).length,
    start: schedule.projectStart,
    finish: finishDayOf(schedule.calendar, {
      start: schedule.projectStart,
      end: schedule.projectEnd,
    }),
    workdays: schedule.calendar.workdaysBetween(schedule.projectStart, schedule.projectEnd),
  };
};

export const durationSteps = (durationDays) => ({
  canShorten: durationDays > SHORTEST_STEP,
  canLengthen: durationDays < MAX_DURATION,
});

export const steppedDuration = (durationDays, step) =>
  Math.min(MAX_DURATION, Math.max(SHORTEST_STEP, durationDays + step));

export const rowNeighbours = (rows, wanted) => {
  const index = wanted ? rows.findIndex((row) => row.kind === wanted.kind && row.id === wanted.id) : -1;
  if (index < 0) return { hasPrevious: rows.length > 0, hasNext: rows.length > 0 };
  return { hasPrevious: index > 0, hasNext: index < rows.length - 1 };
};
