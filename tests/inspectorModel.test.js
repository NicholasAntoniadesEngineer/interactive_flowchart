import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MAX_DURATION } from '../src/domain/chart.js';
import { scheduleChart } from '../src/domain/schedule.js';
import {
  dependencyCandidates,
  distinctOwners,
  durationSteps,
  findPhaseByName,
  moveTasksToGroup,
  nestingOf,
  outermostIds,
  parseOptionalDate,
  parsePinDate,
  parseRequiredText,
  parseWholeNumber,
  phaseMovement,
  phaseSummary,
  projectSummary,
  REQUIRED_MESSAGE,
  rowNeighbours,
  selectionSummary,
  sharedValue,
  SHORTEST_STEP,
  startSource,
  steppedDuration,
  taskMovement,
  taskTiming,
} from '../src/view/inspector/inspectorModel.js';
import { buildChart, buildTask, ONE_WEEK, THREE_DAYS, TWO_DAYS } from './fixtures.js';

const PIN_DATE = '2026-11-30';
const SATURDAY_PIN = '2026-11-21';
const EARLY_PIN = '2026-11-17';
const BEFORE_PROJECT_PIN = '2026-11-02';

const chart = buildChart([
  buildTask({ id: 'a', owner: 'Mia' }),
  buildTask({ id: 'b', dependsOn: ['a'], owner: ' Ana ', durationDays: TWO_DAYS }),
  buildTask({ id: 'c', phaseId: 'phase-b', dependsOn: ['b'], owner: 'Mia' }),
  buildTask({ id: 'd', phaseId: 'phase-b', milestone: true, durationDays: 0 }),
]);

const schedule = scheduleChart(chart);

describe('inspector model', () => {
  test('offers only links that keep the graph acyclic', () => {
    const groups = dependencyCandidates(chart, 'b');
    assert.deepEqual(
      groups.map((group) => [group.phase.id, group.tasks.map((task) => task.id)]),
      [['phase-b', ['d']]],
    );
  });

  test('lists distinct trimmed owners in order', () => {
    assert.deepEqual(distinctOwners(chart), ['Ana', 'Mia']);
  });

  test('matches groups by name regardless of case', () => {
    assert.equal(findPhaseByName(chart, ' phase b ')?.id, 'phase-b');
    assert.equal(findPhaseByName(chart, 'Phase C'), null);
  });

  test('lets a task leave its group only at the ends of the chart', () => {
    assert.deepEqual(taskMovement(chart, 'a'), { canMoveUp: false, canMoveDown: true });
    assert.deepEqual(taskMovement(chart, 'd'), { canMoveUp: true, canMoveDown: false });
    assert.deepEqual(phaseMovement(chart, 'phase-a'), { canMoveUp: false, canMoveDown: true });
  });

  test('reports the last workday as finish and milestones on their start', () => {
    const timing = taskTiming(findTask('a'), schedule);
    assert.equal(schedule.calendar.workdaysBetween(timing.start, timing.finish), ONE_WEEK - 1);
    const milestone = taskTiming(findTask('d'), schedule);
    assert.equal(milestone.finish, milestone.start);
  });

  test('summarises a group span and the project', () => {
    const summary = phaseSummary(chart, schedule, 'phase-a');
    assert.equal(summary.taskCount, TWO_DAYS);
    assert.equal(summary.span.start, schedule.projectStart);
    const project = projectSummary(chart, schedule);
    assert.equal(project.milestoneCount, 1);
    assert.equal(project.workdays, ONE_WEEK + TWO_DAYS + ONE_WEEK);
  });

  test('validates text, numbers and dates', () => {
    assert.deepEqual(parseRequiredText('   '), { error: REQUIRED_MESSAGE });
    assert.deepEqual(parseRequiredText(' Plan '), { value: 'Plan' });
    assert.deepEqual(parseWholeNumber(String(TWO_DAYS), 0, MAX_DURATION), { value: TWO_DAYS });
    assert.ok('error' in parseWholeNumber('1.5', 0, MAX_DURATION));
    assert.ok('error' in parseWholeNumber('', 0, MAX_DURATION));
    assert.deepEqual(parseOptionalDate(''), { value: null });
    assert.ok('error' in parseOptionalDate('2026-02-30'));
    assert.deepEqual(parsePinDate(false)(''), { error: REQUIRED_MESSAGE });
    assert.deepEqual(parsePinDate(true)(''), { value: null });
    assert.deepEqual(parsePinDate(false)(PIN_DATE), { value: PIN_DATE });
  });
});

const nested = buildChart([
  buildTask({ id: 'parent', dependsOn: [] }),
  buildTask({ id: 'child-a', parentId: 'parent', durationDays: TWO_DAYS }),
  buildTask({ id: 'child-b', parentId: 'parent', dependsOn: ['child-a'], durationDays: THREE_DAYS }),
  buildTask({ id: 'later', dependsOn: ['parent'] }),
  buildTask({ id: 'pinned', phaseId: 'phase-b', startNoEarlierThan: PIN_DATE }),
]);

const nestedSchedule = scheduleChart(nested);

const nestedTask = (id) => nested.tasks.find((task) => task.id === id);

describe('inspector model with subtasks', () => {
  test('describes the container, children and nesting moves', () => {
    const parent = nestingOf(nested, 'parent');
    assert.equal(parent.parent, null);
    assert.equal(parent.phase.id, 'phase-a');
    assert.deepEqual(parent.children.map((task) => task.id), ['child-a', 'child-b']);
    assert.equal(parent.canIndent, false);
    assert.equal(parent.canOutdent, false);
    const child = nestingOf(nested, 'child-b');
    assert.equal(child.parent.id, 'parent');
    assert.equal(child.canIndent, true);
    assert.equal(child.canOutdent, true);
    assert.equal(nestingOf(nested, 'later').canIndent, true);
  });

  test('keeps subtasks under their parent and lets top-level tasks cross into the next group', () => {
    assert.deepEqual(taskMovement(nested, 'child-a'), { canMoveUp: false, canMoveDown: true });
    assert.deepEqual(taskMovement(nested, 'child-b'), { canMoveUp: true, canMoveDown: false });
    assert.deepEqual(taskMovement(nested, 'later'), { canMoveUp: true, canMoveDown: true });
    assert.deepEqual(taskMovement(nested, 'pinned'), { canMoveUp: true, canMoveDown: false });
  });

  test('names what decides the start', () => {
    assert.equal(startSource(nested, nestedSchedule, 'pinned'), 'pinned');
    assert.equal(startSource(nested, nestedSchedule, 'child-b'), 'links');
    assert.equal(startSource(nested, nestedSchedule, 'child-a'), 'project');
    assert.equal(startSource(nested, nestedSchedule, 'later'), 'links');
  });

  test('treats a weekend pin snapped to Monday as the start', () => {
    const weekend = buildChart([buildTask({ id: 'solo', startNoEarlierThan: SATURDAY_PIN })]);
    assert.equal(startSource(weekend, scheduleChart(weekend), 'solo'), 'pinned');
  });

  test('names a parent pin that decides the start', () => {
    const pinnedParent = buildChart([
      buildTask({ id: 'top', startNoEarlierThan: SATURDAY_PIN }),
      buildTask({ id: 'free', parentId: 'top' }),
      buildTask({ id: 'early', parentId: 'top', startNoEarlierThan: EARLY_PIN }),
      buildTask({ id: 'linked', parentId: 'top', dependsOn: ['free'], startNoEarlierThan: EARLY_PIN }),
    ]);
    const pinnedSchedule = scheduleChart(pinnedParent);
    assert.equal(startSource(pinnedParent, pinnedSchedule, 'free'), 'parent');
    assert.equal(startSource(pinnedParent, pinnedSchedule, 'early'), 'pinned-parent');
    assert.equal(startSource(pinnedParent, pinnedSchedule, 'linked'), 'pinned-links');
  });

  test('names the project start when it is later than the pin', () => {
    const beforeProject = buildChart([buildTask({ id: 'solo', startNoEarlierThan: BEFORE_PROJECT_PIN })]);
    assert.equal(startSource(beforeProject, scheduleChart(beforeProject), 'solo'), 'pinned-project');
  });

  test('times a summary task from its subtasks', () => {
    const timing = taskTiming(nestedTask('parent'), nestedSchedule);
    assert.equal(timing.summary, true);
    assert.equal(timing.start, nestedSchedule.projectStart);
    assert.equal(timing.workdays, TWO_DAYS + THREE_DAYS);
  });

  test('keeps only the outermost selected tasks', () => {
    assert.deepEqual(outermostIds(nested, ['child-a', 'parent', 'pinned']), ['parent', 'pinned']);
  });

  test('reports shared and mixed values', () => {
    const tasks = nested.tasks.slice(0, THREE_DAYS);
    assert.deepEqual(sharedValue(tasks, (task) => task.phaseId), { mixed: false, value: 'phase-a' });
    assert.deepEqual(sharedValue(nested.tasks, (task) => task.phaseId), { mixed: true, value: null });
  });

  test('summarises a multi-selection span and pins', () => {
    const tasks = [nestedTask('child-a'), nestedTask('later'), nestedTask('pinned')];
    const summary = selectionSummary(tasks, nestedSchedule);
    assert.equal(summary.count, THREE_DAYS);
    assert.equal(summary.start, nestedSchedule.projectStart);
    assert.equal(summary.pinnedCount, 1);
    assert.equal(summary.workdays, nestedSchedule.calendar.workdaysBetween(summary.start, nestedSchedule.projectEnd));
  });

  test('moves tasks to an existing or new group by name', () => {
    const existing = moveTasksToGroup(['later'], 'phase b')(nested);
    assert.equal(existing.tasks.find((task) => task.id === 'later').phaseId, 'phase-b');
    const created = moveTasksToGroup(['parent'], ' Launch ')(nested);
    const launch = created.phases.find((phase) => phase.name === 'Launch');
    assert.ok(launch);
    for (const id of ['parent', 'child-a', 'child-b']) {
      assert.equal(created.tasks.find((task) => task.id === id).phaseId, launch.id);
    }
  });
});

describe('inspector stepper and navigation', () => {
  const rows = [
    { kind: 'phase', id: 'phase-a' },
    { kind: 'task', id: 'a' },
    { kind: 'task', id: 'b' },
  ];

  test('steps a duration by whole workdays within its limits', () => {
    assert.equal(steppedDuration(TWO_DAYS, 1), THREE_DAYS);
    assert.equal(steppedDuration(TWO_DAYS, -1), SHORTEST_STEP);
    assert.equal(steppedDuration(SHORTEST_STEP, -1), SHORTEST_STEP);
    assert.equal(steppedDuration(0, 1), SHORTEST_STEP);
    assert.equal(steppedDuration(MAX_DURATION, 1), MAX_DURATION);
  });

  test('disables the stepper buttons at the limits', () => {
    assert.deepEqual(durationSteps(TWO_DAYS), { canShorten: true, canLengthen: true });
    assert.deepEqual(durationSteps(SHORTEST_STEP), { canShorten: false, canLengthen: true });
    assert.deepEqual(durationSteps(0), { canShorten: false, canLengthen: true });
    assert.deepEqual(durationSteps(MAX_DURATION), { canShorten: true, canLengthen: false });
  });

  test('knows whether a row above or below exists', () => {
    assert.deepEqual(rowNeighbours(rows, { kind: 'phase', id: 'phase-a' }), { hasPrevious: false, hasNext: true });
    assert.deepEqual(rowNeighbours(rows, { kind: 'task', id: 'a' }), { hasPrevious: true, hasNext: true });
    assert.deepEqual(rowNeighbours(rows, { kind: 'task', id: 'b' }), { hasPrevious: true, hasNext: false });
  });

  test('lets a hidden or missing row move into the list', () => {
    assert.deepEqual(rowNeighbours(rows, { kind: 'task', id: 'hidden' }), { hasPrevious: true, hasNext: true });
    assert.deepEqual(rowNeighbours(rows, null), { hasPrevious: true, hasNext: true });
    assert.deepEqual(rowNeighbours([], null), { hasPrevious: false, hasNext: false });
  });
});

function findTask(id) {
  return chart.tasks.find((task) => task.id === id);
}
