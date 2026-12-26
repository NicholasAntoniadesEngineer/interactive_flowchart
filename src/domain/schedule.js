import { calendarFor, dayFromIso } from './calendar.js';
import { successorMap, topologicalOrder } from './dependencyGraph.js';
import { indexTasks, leafDependencyGraph } from './hierarchy.js';

const forwardPass = (orderedLeaves, projectStartDay, calendar) => {
  const early = new Map();
  for (const leaf of orderedLeaves) {
    const ready = Math.max(
      projectStartDay,
      ...leaf.pins.map(dayFromIso),
      ...leaf.dependsOn.map((predecessorId) => early.get(predecessorId).end),
    );
    const start = calendar.snapForward(ready);
    early.set(leaf.id, { start, end: calendar.advance(start, leaf.task.durationDays) });
  }
  return early;
};

const backwardPass = (orderedLeaves, projectEnd, calendar) => {
  const successors = successorMap(orderedLeaves);
  const late = new Map();
  for (const leaf of orderedLeaves.toReversed()) {
    const successorStarts = successors.get(leaf.id).map((id) => late.get(id).start);
    const end = Math.min(projectEnd, ...successorStarts);
    late.set(leaf.id, { start: calendar.retreat(end, leaf.task.durationDays), end });
  }
  return late;
};

const summarize = (spans) =>
  spans.length === 0
    ? null
    : {
        start: Math.min(...spans.map((span) => span.start)),
        end: Math.max(...spans.map((span) => span.end)),
        slack: Math.min(...spans.map((span) => span.slack)),
        critical: spans.some((span) => span.critical),
      };

export const scheduleChart = (chart) => {
  const calendar = calendarFor(chart.skipWeekends);
  const projectStartDay = calendar.snapForward(dayFromIso(chart.projectStart));
  const index = indexTasks(chart.tasks);
  const orderedLeaves = topologicalOrder(leafDependencyGraph(chart.tasks));
  const early = forwardPass(orderedLeaves, projectStartDay, calendar);
  const projectEnd = Math.max(projectStartDay, ...[...early.values()].map((span) => span.end));
  const late = backwardPass(orderedLeaves, projectEnd, calendar);

  const leafSpans = new Map(
    orderedLeaves.map((leaf) => {
      const { start, end } = early.get(leaf.id);
      const slack = calendar.workdaysBetween(end, late.get(leaf.id).end);
      return [leaf.id, { start, end, slack, critical: slack === 0, summary: false }];
    }),
  );

  const tasks = new Map(
    chart.tasks.map((task) => [
      task.id,
      index.hasChildren(task.id)
        ? { ...summarize(index.leafIdsOf(task.id).map((id) => leafSpans.get(id))), summary: true }
        : leafSpans.get(task.id),
    ]),
  );

  const phases = new Map(
    chart.phases.map((phase) => [
      phase.id,
      summarize(
        chart.tasks
          .filter((task) => task.phaseId === phase.id && !index.hasChildren(task.id))
          .map((task) => leafSpans.get(task.id)),
      ),
    ]),
  );

  return { calendar, projectStart: projectStartDay, projectEnd, tasks, phases };
};
