import { indexTasks } from '../../domain/hierarchy.js';
import { DOCUMENT_STATUS_LABELS } from '../format.js';

const DONE_STATUS = 'done';

const outlineOf = (chart, index) => {
  const walk = (taskIds, phase, depth) =>
    taskIds.flatMap((taskId) => [
      { task: index.byId.get(taskId), phase, depth, summary: index.hasChildren(taskId) },
      ...walk(index.childIdsOf(taskId), phase, depth + 1),
    ]);
  return chart.phases.flatMap((phase) => walk(index.rootIdsOf(phase.id), phase, 0));
};

const finishDayOf = (span, calendar, milestone) =>
  milestone || span.end <= span.start ? span.start : calendar.lastWorkdayBefore(span.end);

const workdaysOf = (span, calendar, entry) =>
  entry.summary ? calendar.workdaysBetween(span.start, span.end) : entry.task.durationDays;

export const buildPrintModel = ({ chart, schedule, document, today }, options) => {
  const index = indexTasks(chart.tasks);
  const { calendar } = schedule;
  const outline = outlineOf(chart, index);
  const numbers = new Map(outline.map((entry, position) => [entry.task.id, position + 1]));
  const isVisible = (taskId) =>
    options.completed ||
    index.leafIdsOf(taskId).some((leafId) => index.byId.get(leafId).status !== DONE_STATUS);

  const taskRows = outline
    .filter((entry) => isVisible(entry.task.id))
    .map((entry) => {
      const span = schedule.tasks.get(entry.task.id);
      const milestone = entry.task.milestone && !entry.summary;
      return {
        kind: 'task',
        id: entry.task.id,
        task: entry.task,
        phase: entry.phase,
        phaseSpan: schedule.phases.get(entry.phase.id),
        depth: entry.depth,
        summary: entry.summary,
        milestone,
        number: numbers.get(entry.task.id),
        span,
        finishDay: finishDayOf(span, calendar, milestone),
        workdays: workdaysOf(span, calendar, entry),
        dependsOnNumbers: entry.task.dependsOn.map((taskId) => numbers.get(taskId)),
      };
    });

  const rows = chart.phases.flatMap((phase) => {
    const phaseTasks = taskRows.filter((row) => row.phase.id === phase.id);
    const hasTasks = chart.tasks.some((task) => task.phaseId === phase.id);
    if (hasTasks && phaseTasks.length === 0) return [];
    return [{ kind: 'phase', id: phase.id, phase, span: schedule.phases.get(phase.id) }, ...phaseTasks];
  });

  const visibleTasks = taskRows.map((row) => row.task);
  return Object.freeze({
    title: chart.title,
    printedDay: today,
    today,
    projectStart: schedule.projectStart,
    projectEnd: schedule.projectEnd,
    projectFinish: Math.max(
      schedule.projectStart,
      ...outline.map((entry) =>
        finishDayOf(schedule.tasks.get(entry.task.id), calendar, entry.task.milestone && !entry.summary),
      ),
    ),
    projectWorkdays: calendar.workdaysBetween(schedule.projectStart, schedule.projectEnd),
    statusLabel: DOCUMENT_STATUS_LABELS[document.status],
    phases: chart.phases.filter((phase) => rows.some((row) => row.kind === 'phase' && row.id === phase.id)),
    rows,
    taskCount: taskRows.length,
    hiddenCount: outline.length - taskRows.length,
    features: Object.freeze({
      critical: taskRows.some((row) => !row.summary && row.span.critical),
      milestone: taskRows.some((row) => row.milestone),
      summary: taskRows.some((row) => row.summary),
      pinned: visibleTasks.some((task) => task.startNoEarlierThan),
      link: visibleTasks.some((task) => task.dependsOn.length > 0),
    }),
  });
};
