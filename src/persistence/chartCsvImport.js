import { calendarFor, dayFromIso, isoFromDay, todayDay } from '../domain/calendar.js';
import {
  CHART_FORMAT,
  CHART_VERSION,
  DEFAULT_DURATION,
  MAX_DURATION,
  MILESTONE_DURATION,
  PROGRESS_MAX,
  PROGRESS_MIN,
  TASK_STATUSES,
  GAP_ROWS_MAX,
  GAP_ROWS_MIN,
  nextPhaseColor,
} from '../domain/chart.js';
import { TASK_KEYS, parseChart, serializeChart } from '../domain/chartSchema.js';
import { DependencyCycleError, topologicalOrder } from '../domain/dependencyGraph.js';
import { indexTasks, leafDependencyGraph } from '../domain/hierarchy.js';
import { scheduleChart } from '../domain/schedule.js';
import {
  COLUMNS,
  COLUMN_KEYS,
  CSV_EXTENSION,
  REVISION_PREFIX,
  ROW_TYPES,
  STATUS_LABELS,
  computedCells,
} from './chartCsvFormat.js';
import {
  CELL_STATES,
  decideDateOrder,
  formatDate,
  hasValue,
  looksCoercible,
  multiLine,
  parseExported,
  readDate,
  readPercent,
  readTable,
  readText,
  readWhole,
  singleLine,
  textUnchanged,
  typedText,
} from './chartCsvRead.js';
import { cleanCell, parseYesNo } from './csvValues.js';

const KINDS = Object.freeze({ project: 'project', group: 'group', task: 'task', milestone: 'milestone' });
const TYPE_KEYS = Object.freeze(
  Object.fromEntries(Object.entries(ROW_TYPES).map(([key, label]) => [label.toLowerCase(), key])),
);
const STATUS_KEYS = Object.freeze(
  Object.fromEntries(
    TASK_STATUSES.flatMap((status) => [
      [status, status],
      [STATUS_LABELS[status].toLowerCase(), status],
    ]),
  ),
);
const STATUS_CHOICES = 'Not started, In progress, Blocked or Done';
const DEFAULT_STATUS = TASK_STATUSES[0];
const DONE_STATUS = 'done';
const DEFAULT_GROUP_NAME = 'Group 1';
const UNTITLED = 'Untitled chart';
const HEX_COLOUR = /^#[0-9a-f]{6}$/i;
const SAMPLE_COLOUR = '#3a6ff7';
const CSV_SUFFIX = new RegExp(`\\${CSV_EXTENSION}$`, 'i');
const WHOLE_NUMBER = /^\d+$/;
const DECIMAL_NUMBER = /^[+-]?\d+[.,]\d+$/;
const NUMBER_LIST = /^[\d;,\s]+$/;
const NUMBER_LIST_SPLIT = /[;,\s]+/;
const NAME_LIST_SPLIT = /[;\n]/;
const PAIR = 2;
const PROGRESS_LIMITS = Object.freeze({ minimum: PROGRESS_MIN, maximum: PROGRESS_MAX });
const ID_PREFIXES = Object.freeze({ chart: 'chart', phase: 'phase', task: 'task' });

const groupKey = (text) => singleLine(text).normalize('NFC').toLowerCase();

const sameList = (left, right) => left.length === right.length && left.every((item, index) => item === right[index]);

const sameSet = (left, right) => left.length === right.length && left.every((item) => right.includes(item));

const listed = (labels) =>
  labels.length <= 1 ? labels.join('') : `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;

const groupedBy = (items, keyOf) => {
  const lists = new Map();
  for (const item of items) lists.set(keyOf(item), [...(lists.get(keyOf(item)) ?? []), item]);
  return lists;
};

const mergeOrder = (fileList, baseList) => {
  const inBase = new Set(baseList);
  const inFile = new Set(fileList);
  const fileKnown = fileList.filter((item) => inBase.has(item));
  const baseSeen = baseList.filter((item) => inFile.has(item));
  if (!sameList(fileKnown, baseSeen)) return [...fileList, ...baseList.filter((item) => !inFile.has(item))];
  const merged = [...baseList];
  fileList.forEach((item, position) => {
    if (inBase.has(item)) return;
    const previous = fileList[position - 1];
    merged.splice(previous === undefined ? 0 : merged.indexOf(previous) + 1, 0, item);
  });
  return merged;
};

const findLoop = (nodes, stuckIds) => {
  const stuck = new Set(stuckIds);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const path = [];
  let current = stuckIds[0];
  while (!path.includes(current)) {
    path.push(current);
    current = byId.get(current).dependsOn.find((id) => stuck.has(id));
  }
  return path.slice(path.indexOf(current));
};

const keptBends = (linkBends, tasks) => {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return Object.fromEntries(
    Object.entries(linkBends)
      .map(([successorId, bends]) => [
        successorId,
        Object.fromEntries(
          Object.entries(bends).filter(([predecessorId]) => byId.get(successorId)?.dependsOn.includes(predecessorId)),
        ),
      ])
      .filter(([, bends]) => Object.keys(bends).length > 0),
  );
};

const taskRecord = (entry) => ({
  id: entry.id,
  phaseId: entry.groupId,
  parentId: entry.parentId,
  name: entry.name,
  owner: entry.owner,
  durationDays: entry.durationDays,
  startNoEarlierThan: entry.pin,
  dependsOn: entry.dependsOn,
  status: entry.status,
  progressPercent: entry.progressPercent,
  milestone: entry.milestone,
  notes: entry.notes,
  cost: entry.cost,
});

const sameTask = (left, right) => TASK_KEYS.every((key) => JSON.stringify(left[key]) === JSON.stringify(right[key]));

const finishOf = (chart) => computedCells(chart).project.finish;

const build = (options, report) => {
  const table = readTable(options.text, report);
  if (!table) return null;
  const { rows } = table;
  const warn = (message) => report.warnings.push(message);
  const fail = (message) => report.errors.push(message);
  const failed = () => report.errors.length > 0;

  const typeOf = (row) => TYPE_KEYS[cleanCell(row.cells.type ?? '').toLowerCase()] ?? null;
  const [projectRow = null, ...spareProjectRows] = rows.filter((row) => typeOf(row) === KINDS.project);
  for (const row of spareProjectRows) warn(`Row ${row.number}: a file has one Project row. This one was ignored.`);
  const projectId = projectRow?.cells.id || '';
  const base =
    options.baseline && (projectRow === null || projectId === options.baseline.id) ? options.baseline : null;
  if (base && !projectRow) warn('No Project row. Updating the open chart.');
  const revisionMatches = Boolean(
    base &&
      projectRow &&
      options.baselineRevision &&
      cleanCell(projectRow.cells.exported ?? '') === `${REVISION_PREFIX}${options.baselineRevision}`,
  );
  if (base) {
    for (const key of COLUMN_KEYS.filter((candidate) => !table.columns.has(candidate))) {
      warn(`Column ${COLUMNS[key]} is not in the file. It was left unchanged.`);
    }
  }

  const basePhases = new Map((base?.phases ?? []).map((phase) => [phase.id, phase]));
  const baseTasks = new Map((base?.tasks ?? []).map((task) => [task.id, task]));
  const baseIndex = indexTasks(base?.tasks ?? []);
  const baseCells = base ? computedCells(base) : null;
  const groupRows = [];
  const taskRows = [];
  for (const row of rows) {
    if (row === projectRow || spareProjectRows.includes(row)) continue;
    const type = typeOf(row);
    const typed = cleanCell(row.cells.type ?? '');
    if (type === KINDS.group || (type === null && basePhases.has(row.cells.id ?? ''))) groupRows.push(row);
    else if (type !== null || typed === '') taskRows.push(row);
    else fail(`Row ${row.number}, ${COLUMNS.type}: "${typed}" is not Project, Group, Task or Milestone.`);
  }

  const dates = decideDateOrder(rows, options.locale, report);
  if (!dates) return null;

  const readDays = (row) => {
    const cell = readWhole(row, 'days', report);
    if (!hasValue(cell) || cell.value <= MAX_DURATION) return cell;
    fail(`Row ${row.number}, ${COLUMNS.days}: ${cell.value} is over the limit of ${MAX_DURATION}.`);
    return { state: CELL_STATES.absent, value: null };
  };
  const rowValues = new Map(
    [...groupRows, ...taskRows].map((row) => [
      row,
      {
        start: readDate(row, 'start', dates.order, report),
        finish: readDate(row, 'finish', dates.order, report),
        notBefore: readDate(row, 'notBefore', dates.order, report),
        days: readDays(row),
        exported: parseExported(row.cells.exported),
      },
    ]),
  );

  const titleFromFile = () => {
    const stem = (options.filename ?? '').replace(CSV_SUFFIX, '').trim();
    if (stem !== '') return stem;
    warn(`The file has no title. The chart was called "${UNTITLED}".`);
    return UNTITLED;
  };
  const titleOf = () => {
    const cell = projectRow ? readText(projectRow, 'name') : null;
    if (cell && hasValue(cell)) {
      if (base && textUnchanged(cell.value, base.title, singleLine)) return base.title;
      return typedText(cell.value, singleLine);
    }
    if (!base) return titleFromFile();
    if (cell?.state === CELL_STATES.blank) warn(`Row ${projectRow.number}: the title is empty. The title was kept.`);
    return base.title;
  };
  const title = titleOf();

  const projectStartOf = () => {
    const cell = projectRow ? readDate(projectRow, 'start', dates.order, report) : null;
    if (cell && hasValue(cell)) return cell.value;
    if (base) return base.projectStart;
    const starts = taskRows.map((row) => rowValues.get(row).start).filter(hasValue).map((start) => start.value);
    const earliest = starts.length > 0 ? starts.reduce((low, start) => (start < low ? start : low)) : options.today;
    warn(`The file has no project start. The plan starts on ${formatDate(earliest)}.`);
    return earliest;
  };
  const projectStart = projectStartOf();

  const skipWeekendsOf = () => {
    const stored = base?.skipWeekends ?? false;
    const cell = projectRow ? readText(projectRow, 'skipWeekends') : null;
    if (!cell || !hasValue(cell)) return stored;
    const answer = parseYesNo(cell.value);
    if (answer !== null) return answer;
    fail(`Row ${projectRow.number}, ${COLUMNS.skipWeekends}: "${cell.value}" is not Yes or No.`);
    return stored;
  };
  const skipWeekends = skipWeekendsOf();
  const calendar = calendarFor(skipWeekends);
  if (!base && !projectRow) warn(`No Project row. A new chart "${title}" was made.`);
  if (base && projectRow && revisionMatches) {
    const finish = readDate(projectRow, 'finish', dates.order, report);
    const days = readWhole(projectRow, 'days', report);
    const edited =
      (hasValue(finish) && finish.value !== baseCells.project.finish) ||
      (hasValue(days) && days.value !== baseCells.project.days);
    if (edited) {
      warn(`Row ${projectRow.number}: the project's Finish and Days come from its tasks, so the change was ignored.`);
    }
  }

  const usedIds = new Set([...basePhases.keys(), ...baseTasks.keys(), ...rows.map((row) => row.cells.id ?? '')]);
  const freshId = (prefix) => {
    let id = options.newId(prefix);
    while (usedIds.has(id)) id = options.newId(prefix);
    usedIds.add(id);
    return id;
  };

  const groups = (base?.phases ?? []).map((phase) => ({
    id: phase.id,
    name: phase.name,
    color: phase.color,
    gapRows: phase.gapRows,
    base: phase,
    row: null,
  }));
  const groupOfRow = new Map();
  const colourOf = (row, stored) => {
    const cell = readText(row, 'colour');
    if (!hasValue(cell)) return stored ?? nextPhaseColor({ phases: groups });
    if (HEX_COLOUR.test(cell.value)) return cell.value.toLowerCase();
    warn(
      `Row ${row.number}, ${COLUMNS.colour}: "${cell.value}" is not a colour like ${SAMPLE_COLOUR}. The colour was kept.`,
    );
    return stored ?? nextPhaseColor({ phases: groups });
  };
  const groupNameOf = (row, stored) => {
    const cell = readText(row, 'name');
    if (hasValue(cell)) {
      if (stored !== null && textUnchanged(cell.value, stored, singleLine)) return stored;
      return typedText(cell.value, singleLine);
    }
    if (stored !== null && cell.state === CELL_STATES.absent) return stored;
    fail(`Row ${row.number}: a group needs a name.`);
    return stored ?? '';
  };
  const gapRowsOf = (row, stored) => {
    const cell = readWhole(row, 'gapRows', report);
    if (!hasValue(cell)) return stored;
    if (cell.value > GAP_ROWS_MAX) {
      fail(`Row ${row.number}, ${COLUMNS.gapRows}: ${cell.value} is over the limit of ${GAP_ROWS_MAX}.`);
      return stored;
    }
    return cell.value;
  };
  const attachGroupRow = (row, group, id) => {
    const groupName = groupNameOf(row, group?.base?.name ?? null);
    const color = colourOf(row, group?.color ?? null);
    const gapRows = gapRowsOf(row, group?.gapRows ?? GAP_ROWS_MIN);
    const attached = group ?? { id, base: null };
    Object.assign(attached, { name: groupName, color, gapRows, row });
    if (!group) groups.push(attached);
    groupOfRow.set(row, attached);
  };
  const claimedGroups = new Map();
  for (const row of groupRows.filter((candidate) => candidate.cells.id)) {
    const { id } = row.cells;
    const first = claimedGroups.get(id);
    if (first) {
      warn(`Row ${row.number} repeats row ${first.number}'s ID and was added as a new group.`);
      attachGroupRow(row, null, freshId(ID_PREFIXES.phase));
    } else {
      claimedGroups.set(id, row);
      attachGroupRow(row, groups.find((group) => group.id === id) ?? null, id);
    }
  }
  for (const row of groupRows.filter((candidate) => !candidate.cells.id)) {
    const key = groupKey(typedText(row.cells.name ?? '', singleLine));
    const match = groups.find((group) => group.base && !group.row && groupKey(group.base.name) === key) ?? null;
    attachGroupRow(row, match, match?.id ?? freshId(ID_PREFIXES.phase));
  }

  const editText = (row, key, stored, normalize, guarded) => {
    const cell = readText(row, key);
    if (cell.state === CELL_STATES.absent) return stored;
    if (cell.state === CELL_STATES.blank) return normalize(stored) === '' ? stored : '';
    if (textUnchanged(cell.value, stored, normalize)) return stored;
    if (guarded && looksCoercible(stored)) {
      warn(
        `Row ${row.number}, ${COLUMNS[key]}: "${stored}" can be rewritten by a spreadsheet, so "${cell.value}" was not read. Change it in the app.`,
      );
      return stored;
    }
    return typedText(cell.value, normalize);
  };
  const nameOf = (row, stored) => {
    const cell = readText(row, 'name');
    if (hasValue(cell)) return editText(row, 'name', stored ?? '', singleLine, stored !== null);
    if (stored !== null && cell.state === CELL_STATES.absent) return stored;
    fail(`Row ${row.number}: ${COLUMNS.name} is empty.`);
    return stored ?? '';
  };
  const statusOf = (row, stored) => {
    const cell = readText(row, 'status');
    if (!hasValue(cell)) return stored;
    const status = STATUS_KEYS[cleanCell(cell.value).toLowerCase()];
    if (status) return status;
    fail(`Row ${row.number}, ${COLUMNS.status}: "${cell.value}" is not ${STATUS_CHOICES}.`);
    return stored;
  };

  const entries = [];
  const byId = new Map();
  const byNumber = new Map();
  for (const row of taskRows) {
    const typedId = row.cells.id || '';
    const first = typedId === '' ? null : (byId.get(typedId) ?? null);
    if (first) warn(`Row ${row.number} repeats row ${first.row.number}'s ID and was added as a new task.`);
    const baseTask = first || typedId === '' ? null : (baseTasks.get(typedId) ?? null);
    const numberCell = first ? null : readWhole(row, 'number', report);
    const numberOwner = numberCell && hasValue(numberCell) ? (byNumber.get(numberCell.value) ?? null) : null;
    if (numberOwner) {
      warn(
        `Row ${row.number} repeats row ${numberOwner.row.number}'s #. Links to #${numberCell.value} go to row ${numberOwner.row.number}.`,
      );
    }
    const storedStatus = baseTask?.status ?? DEFAULT_STATUS;
    const storedProgress = baseTask?.progressPercent ?? PROGRESS_MIN;
    const status = statusOf(row, storedStatus);
    const progressCell = readPercent(row, 'progress', PROGRESS_LIMITS, report);
    const progressEdited = hasValue(progressCell) && (baseTask === null || progressCell.value !== storedProgress);
    const progress = hasValue(progressCell) ? progressCell.value : storedProgress;
    const becameDone = status === DONE_STATUS && (baseTask === null || storedStatus !== DONE_STATUS);
    const entry = {
      row,
      kept: false,
      id: first || typedId === '' ? freshId(ID_PREFIXES.task) : typedId,
      number: numberCell && hasValue(numberCell) && !numberOwner ? numberCell.value : null,
      base: baseTask,
      name: nameOf(row, baseTask?.name ?? null),
      owner: editText(row, 'owner', baseTask?.owner ?? '', singleLine, baseTask !== null),
      cost: editText(row, 'cost', baseTask?.cost ?? '', singleLine, baseTask !== null),
      notes: editText(row, 'notes', baseTask?.notes ?? '', multiLine, false),
      status,
      progressPercent: becameDone && !progressEdited ? PROGRESS_MAX : progress,
      groupId: null,
      groupName: null,
      groupChanged: false,
      parentId: null,
      parentChanged: false,
      dependsOn: [],
      pin: null,
      startEdit: null,
      milestone: false,
      durationDays: DEFAULT_DURATION,
    };
    entries.push(entry);
    byId.set(entry.id, entry);
    if (entry.number !== null) byNumber.set(entry.number, entry);
  }

  const missing = (base?.tasks ?? []).filter((task) => !byId.has(task.id));
  const removing = options.removeMissing ?? revisionMatches;
  const keptEntries = removing
    ? []
    : missing.map((task) => ({
        row: null,
        kept: true,
        id: task.id,
        number: null,
        base: task,
        name: task.name,
        owner: task.owner,
        cost: task.cost,
        notes: task.notes,
        status: task.status,
        progressPercent: task.progressPercent,
        groupId: task.phaseId,
        groupName: null,
        groupChanged: false,
        parentId: task.parentId,
        parentChanged: false,
        dependsOn: task.dependsOn,
        pin: task.startNoEarlierThan,
        startEdit: null,
        milestone: task.milestone,
        durationDays: task.durationDays,
      }));
  const all = [...entries, ...keptEntries];
  const allById = new Map(all.map((entry) => [entry.id, entry]));
  const rowLabel = (entry) => (entry.row ? `Row ${entry.row.number} "${entry.name}"` : `"${entry.name}"`);
  const linkLabel = (entry) => {
    if (entry.number !== null) return `#${entry.number} "${entry.name}"`;
    return entry.row ? `row ${entry.row.number} "${entry.name}"` : `"${entry.name}"`;
  };
  const groupById = (id) => groups.find((group) => group.id === id);

  const findGroup = (key, rowNumber) => {
    const named = groups.filter((group) => groupKey(group.name) === key);
    const pool = named.length > 0 ? named : groups.filter((group) => group.base && groupKey(group.base.name) === key);
    const above = pool.filter((group) => group.row && group.row.number < rowNumber);
    if (pool.length <= 1 || above.length === 0) return pool[0] ?? null;
    return above.reduce((nearest, group) => (group.row.number > nearest.row.number ? group : nearest));
  };
  for (const entry of entries) {
    const cell = readText(entry.row, 'group');
    if (!hasValue(cell)) {
      entry.groupId = entry.base?.phaseId ?? null;
      continue;
    }
    const typed = typedText(cell.value, singleLine);
    const stored = entry.base ? basePhases.get(entry.base.phaseId) : null;
    const unchanged =
      stored && (textUnchanged(cell.value, stored.name, singleLine) || groupKey(typed) === groupKey(stored.name));
    if (unchanged) entry.groupId = stored.id;
    else entry.groupName = typed;
  }
  for (const group of groups.filter((candidate) => candidate.base)) {
    if (group.name !== group.base.name) continue;
    const members = entries.filter((entry) => entry.base?.phaseId === group.id);
    if (members.length === 0 || keptEntries.some((entry) => entry.base.phaseId === group.id)) continue;
    const keys = new Set(members.map((entry) => (entry.groupName === null ? null : groupKey(entry.groupName))));
    const [key] = keys;
    if (keys.size !== 1 || key === null || findGroup(key, 0) !== null) continue;
    const oldKey = groupKey(group.base.name);
    if (entries.some((entry) => entry.groupName !== null && groupKey(entry.groupName) === oldKey)) continue;
    const renamed = members[0].groupName;
    warn(`Group "${group.base.name}" was renamed "${renamed}", because every task in it now names "${renamed}".`);
    group.name = renamed;
  }
  for (const entry of entries.filter((candidate) => candidate.groupName !== null)) {
    let group = findGroup(groupKey(entry.groupName), entry.row.number);
    if (!group) {
      group = {
        id: freshId(ID_PREFIXES.phase),
        name: entry.groupName,
        color: nextPhaseColor({ phases: groups }),
        gapRows: GAP_ROWS_MIN,
        base: null,
        row: null,
      };
      groups.push(group);
    }
    entry.groupId = group.id;
    entry.groupChanged = entry.base ? group.id !== entry.base.phaseId : true;
  }

  const namedEntries = groupedBy(all, (entry) => groupKey(entry.name));
  const resolveReference = (part) => {
    const text = cleanCell(part);
    if (WHOLE_NUMBER.test(text)) {
      const owner = byNumber.get(Number(text));
      return owner ? { entry: owner } : { missingNumber: Number(text) };
    }
    if (allById.has(text)) return { entry: allById.get(text) };
    const matches = namedEntries.get(groupKey(typedText(text, singleLine))) ?? [];
    if (matches.length === 1) return { entry: matches[0] };
    return matches.length === 0 ? { unknown: text } : { matches, text };
  };
  const ambiguous = (row, key, reference) =>
    fail(
      `Row ${row.number}, ${COLUMNS[key]}: "${reference.text}" is the name of ${listed(reference.matches.map((match) => (match.number === null ? linkLabel(match) : `#${match.number}`)))}. Use the number.`,
    );

  for (const entry of entries) {
    const cell = readText(entry.row, 'parent');
    const storedParent = entry.base?.parentId ?? null;
    if (cell.state === CELL_STATES.absent) {
      entry.parentId = storedParent !== null && allById.has(storedParent) ? storedParent : null;
      if (storedParent !== null && entry.parentId === null) {
        warn(
          `${rowLabel(entry)}: its parent "${baseTasks.get(storedParent).name}" is not in the file, so it was placed at the top level.`,
        );
      }
    } else if (hasValue(cell)) {
      const reference = resolveReference(cell.value);
      if (reference.entry) entry.parentId = reference.entry.id;
      else if (reference.matches) ambiguous(entry.row, 'parent', reference);
      else if (reference.unknown !== undefined) {
        warn(
          `Row ${entry.row.number}, ${COLUMNS.parent}: no task called "${reference.unknown}". "${entry.name}" was placed at the top level.`,
        );
      } else if (storedParent !== null && allById.get(storedParent)?.kept) entry.parentId = storedParent;
      else {
        warn(
          `Row ${entry.row.number}: no task #${reference.missingNumber}. "${entry.name}" was placed at the top level.`,
        );
      }
    }
    entry.parentChanged = entry.parentId !== storedParent;
  }
  const loopKeys = new Set();
  for (const entry of all) {
    if (entry.parentId === entry.id) {
      fail(`${rowLabel(entry)} is its own parent.`);
      continue;
    }
    const path = [];
    let current = entry;
    while (current && !path.includes(current)) {
      path.push(current);
      current = current.parentId === null ? null : allById.get(current.parentId);
    }
    if (!current || current.parentId === current.id) continue;
    const loop = path.slice(path.indexOf(current));
    const loopKey = loop
      .map((member) => member.id)
      .sort()
      .join('\n');
    if (loopKeys.has(loopKey)) continue;
    loopKeys.add(loopKey);
    const numbers = loop.filter((member) => member.row).map((member) => member.row.number);
    if (loop.length === PAIR && numbers.length === PAIR) {
      fail(`Rows ${Math.min(...numbers)} and ${Math.max(...numbers)} are each other's parent.`);
    } else fail(`${listed(loop.map(rowLabel))} form a parent loop.`);
  }

  const linkTargets = new Map();
  for (const entry of entries) {
    const cell = readText(entry.row, 'dependsOn');
    const stored = entry.base?.dependsOn ?? [];
    if (cell.state === CELL_STATES.absent) {
      linkTargets.set(entry, stored);
      continue;
    }
    if (!hasValue(cell)) {
      linkTargets.set(entry, []);
      continue;
    }
    const parts = (
      NUMBER_LIST.test(cell.value) ? cell.value.split(NUMBER_LIST_SPLIT) : cell.value.split(NAME_LIST_SPLIT)
    )
      .map((part) => part.trim())
      .filter((part) => part !== '');
    const targets = [];
    const missingNumbers = [];
    for (const part of parts) {
      if (DECIMAL_NUMBER.test(part)) {
        fail(`Row ${entry.row.number}, ${COLUMNS.dependsOn}: "${part}" is not a whole task number.`);
        continue;
      }
      const reference = resolveReference(part);
      if (reference.entry) targets.push(reference.entry.id);
      else if (reference.matches) ambiguous(entry.row, 'dependsOn', reference);
      else if (reference.unknown !== undefined) {
        fail(`Row ${entry.row.number}, ${COLUMNS.dependsOn}: no task called "${reference.unknown}".`);
      } else missingNumbers.push(reference.missingNumber);
    }
    const keptLinks = stored.filter((id) => allById.get(id)?.kept);
    if (missingNumbers.length > 0 && keptLinks.length > 0) targets.push(...keptLinks);
    else {
      for (const number of missingNumbers) {
        warn(`${rowLabel(entry)}: link to #${number} removed, that task is not in the file.`);
      }
    }
    linkTargets.set(entry, targets);
  }
  for (const entry of keptEntries) linkTargets.set(entry, entry.base.dependsOn);
  if (failed()) return null;

  const rowAbove = new Map();
  const entryOfRow = new Map(entries.map((entry) => [entry.row, entry]));
  let previousItem = null;
  for (const row of rows) {
    const item = groupOfRow.has(row) ? { group: groupOfRow.get(row) } : { entry: entryOfRow.get(row) };
    if (!item.group && !item.entry) continue;
    if (item.entry) rowAbove.set(item.entry, previousItem);
    previousItem = item;
  }
  const followers = [];
  const settleGroup = (entry, trail) => {
    if (entry.groupId !== null) return entry.groupId;
    if (trail.has(entry)) return null;
    trail.add(entry);
    const parent = entry.parentId === null ? null : allById.get(entry.parentId);
    const inherited = parent ? settleGroup(parent, trail) : null;
    if (inherited !== null) {
      entry.groupId = inherited;
      return inherited;
    }
    const above = rowAbove.get(entry) ?? null;
    const followed = above?.group ? above.group.id : above?.entry ? settleGroup(above.entry, trail) : null;
    if (followed !== null) {
      entry.groupId = followed;
      followers.push(entry);
    }
    return followed;
  };
  let madeDefaultGroup = false;
  for (const entry of entries) {
    if (settleGroup(entry, new Set()) !== null) continue;
    if (groups.length === 0) {
      groups.push({
        id: freshId(ID_PREFIXES.phase),
        name: DEFAULT_GROUP_NAME,
        color: nextPhaseColor({ phases: groups }),
        gapRows: GAP_ROWS_MIN,
        base: null,
        row: null,
      });
      madeDefaultGroup = true;
      warn(`The file names no groups. All tasks were placed in "${DEFAULT_GROUP_NAME}".`);
    } else if (!madeDefaultGroup) warn(`${rowLabel(entry)} has no group. It was placed in "${groups[0].name}".`);
    entry.groupId = groups[0].id;
  }
  if (!madeDefaultGroup) {
    for (const entry of followers.filter((follower) => follower.row.cells.group !== null)) {
      warn(`${rowLabel(entry)} has no group. It was placed in "${groupById(entry.groupId).name}", like the row above.`);
    }
    if (followers.some((follower) => follower.row.cells.group === null)) {
      warn(`Column ${COLUMNS.group} is not in the file. New tasks were placed with the row above.`);
    }
  }

  const depthOf = (entry) => {
    let depth = 0;
    for (let parent = entry; parent.parentId !== null; parent = allById.get(parent.parentId)) depth += 1;
    return depth;
  };
  const depths = new Map(all.map((entry) => [entry, depthOf(entry)]));
  for (const entry of [...all].sort((left, right) => depths.get(left) - depths.get(right))) {
    if (entry.parentId === null) continue;
    const parent = allById.get(entry.parentId);
    if (entry.groupId === parent.groupId) continue;
    if (entry.row && entry.base && entry.groupChanged && !entry.parentChanged) {
      entry.parentId = null;
      entry.parentChanged = true;
      warn(
        `${rowLabel(entry)} moved to ${groupById(entry.groupId).name} and no longer sits under "${parent.name}".`,
      );
      continue;
    }
    if (entry.row && entry.groupChanged) {
      warn(`${rowLabel(entry)} sits under "${parent.name}", so it stays in ${groupById(parent.groupId).name}.`);
    } else if (entry.row && entry.base && entry.parentChanged) {
      warn(`${rowLabel(entry)} now sits under "${parent.name}", so it moved to ${groupById(parent.groupId).name}.`);
    }
    entry.groupId = parent.groupId;
  }

  const index = indexTasks(all.map((entry) => ({ id: entry.id, parentId: entry.parentId })));
  for (const entry of all) {
    const stored = entry.base?.dependsOn ?? [];
    const kept = [];
    for (const targetId of new Set(linkTargets.get(entry))) {
      const target = allById.get(targetId);
      if (targetId === entry.id) warn(`Row ${entry.row.number}: a task cannot depend on itself.`);
      else if (!target) {
        warn(`${rowLabel(entry)}: link to "${baseTasks.get(targetId).name}" removed, that task is not in the file.`);
      } else if (index.isRelated(entry.id, targetId)) {
        warn(
          `${rowLabel(entry)}: link to ${linkLabel(target)} removed. A task cannot depend on its own summary or subtask.`,
        );
      } else kept.push(targetId);
    }
    entry.dependsOn = sameSet(kept, stored) ? stored : kept;
  }

  let unreadDates = false;
  const rangeOf = (entry, values, reference) => {
    const start = hasValue(values.start) ? values.start.value : (reference?.start ?? null);
    if (start === null) return { problem: 'no-start' };
    const finish = values.finish.value;
    if (finish < start) return { problem: 'before', start, finish };
    const days = calendar.workdaysBetween(dayFromIso(start), dayFromIso(finish) + 1);
    return days === 0 ? { problem: 'empty', start, finish } : { days, finish };
  };
  const lengthFromFinish = (entry, values, reference, stored) => {
    const range = rangeOf(entry, values, reference);
    if (range.problem === 'no-start') {
      warn(`${rowLabel(entry)}: Finish needs a Start to give a length. Finish was ignored.`);
      return stored;
    }
    if (range.problem === 'before') {
      warn(
        `${rowLabel(entry)}: Finish ${formatDate(range.finish)} is before Start ${formatDate(range.start)}. Finish was ignored.`,
      );
      return stored;
    }
    if (range.problem === 'empty') {
      warn(
        `${rowLabel(entry)}: ${formatDate(range.start)} to ${formatDate(range.finish)} has no working day. Its length was set to 1 day.`,
      );
      return { milestone: false, durationDays: 1 };
    }
    if (range.days > MAX_DURATION) {
      fail(
        `Row ${entry.row.number}, ${COLUMNS.finish}: ${formatDate(range.finish)} would make this task ${range.days} workdays long. Check the year.`,
      );
      return stored;
    }
    return { milestone: false, durationDays: range.days };
  };
  const givenLength = (type, values) => {
    if (type === KINDS.milestone) return { milestone: true, durationDays: MILESTONE_DURATION };
    if (!hasValue(values.days)) return { milestone: false, durationDays: DEFAULT_DURATION };
    if (values.days.value === MILESTONE_DURATION) {
      return { milestone: type !== KINDS.task, durationDays: MILESTONE_DURATION };
    }
    return { milestone: false, durationDays: values.days.value };
  };
  const settleLength = (entry) => {
    const { row, base: stored } = entry;
    const values = rowValues.get(row);
    const type = typeOf(row);
    const reference = values.exported ?? (stored && revisionMatches ? baseCells.tasks.get(stored.id) : null);
    if (stored && !reference && (hasValue(values.start) || hasValue(values.finish))) unreadDates = true;
    const startChanged = hasValue(values.start) && (reference ? values.start.value !== reference.start : !stored);
    const pinCell = values.notBefore;
    const storedPin = stored?.startNoEarlierThan ?? null;
    entry.pin = pinCell.state === CELL_STATES.absent ? storedPin : pinCell.value;
    const pinEdited = stored ? entry.pin !== storedPin : !reference && hasValue(pinCell);
    if (startChanged && !pinEdited) entry.startEdit = values.start.value;
    if (startChanged && pinEdited && stored && values.start.value !== entry.pin) {
      warn(`${rowLabel(entry)}: Not before and Start both changed. Not before was used.`);
    }
    const daysGiven = hasValue(values.days);
    const finishGiven = hasValue(values.finish);
    const wasLeaf = stored ? !baseIndex.hasChildren(stored.id) : true;
    const daysDiffer = (expected) => daysGiven && values.days.value !== expected;
    const daysChanged = reference
      ? daysDiffer(reference.days)
      : stored
        ? wasLeaf && daysDiffer(stored.durationDays)
        : daysGiven;
    const finishChanged = finishGiven && (reference ? values.finish.value !== reference.finish : !stored);
    if (index.hasChildren(entry.id)) {
      if (stored?.milestone || type === KINDS.milestone) {
        warn(`${rowLabel(entry)} has subtasks, so it is a summary and not a milestone.`);
      }
      if (reference || !stored ? daysChanged || finishChanged : false) {
        warn(
          `${rowLabel(entry)} is a summary. Its Finish and Days come from its subtasks, so the change was ignored.`,
        );
      }
      entry.milestone = false;
      entry.durationDays = stored && !stored.milestone ? stored.durationDays : DEFAULT_DURATION;
      return;
    }
    const before = stored
      ? { milestone: stored.milestone, durationDays: stored.durationDays }
      : givenLength(type, values);
    const wantsMilestone = type === KINDS.milestone;
    const typeChanged = stored !== null && type !== null && wantsMilestone !== stored.milestone;
    const typeClash = (word, days) =>
      warn(`${rowLabel(entry)}: Type says ${word} and Days says ${days}. Type was used.`);
    let after = before;
    if (!stored && wantsMilestone && daysGiven && values.days.value !== MILESTONE_DURATION) {
      typeClash(ROW_TYPES.milestone, values.days.value);
    } else if (typeChanged && wantsMilestone) {
      after = { milestone: true, durationDays: MILESTONE_DURATION };
      if (daysChanged && values.days.value !== MILESTONE_DURATION) typeClash(ROW_TYPES.milestone, values.days.value);
    } else if (typeChanged) {
      const typedDays = daysChanged && values.days.value > MILESTONE_DURATION ? values.days.value : null;
      const storedDays = stored.durationDays > MILESTONE_DURATION ? stored.durationDays : DEFAULT_DURATION;
      after = { milestone: false, durationDays: typedDays ?? storedDays };
      if (daysChanged && typedDays === null) typeClash(ROW_TYPES.task, values.days.value);
    } else if (daysChanged) {
      if (stored) {
        after =
          values.days.value === MILESTONE_DURATION
            ? { milestone: true, durationDays: MILESTONE_DURATION }
            : { milestone: false, durationDays: values.days.value };
      }
      const range = finishChanged && after.durationDays > MILESTONE_DURATION ? rangeOf(entry, values, reference) : null;
      if (range?.days !== undefined && range.days !== after.durationDays) {
        warn(`${rowLabel(entry)}: Days and Finish disagree. Days was used.`);
      }
    } else if (finishChanged && before.milestone) {
      if (!hasValue(values.start) || values.start.value !== values.finish.value) {
        warn(
          `${rowLabel(entry)} is a milestone and has no length. Finish was ignored. Change Start to move it.`,
        );
      }
    } else if (finishChanged) after = lengthFromFinish(entry, values, reference, before);
    entry.milestone = after.milestone;
    entry.durationDays = after.durationDays;
  };
  for (const entry of entries) settleLength(entry);
  for (const entry of keptEntries.filter((kept) => kept.milestone && index.hasChildren(kept.id))) {
    warn(`${rowLabel(entry)} has subtasks, so it is a summary and not a milestone.`);
    entry.milestone = false;
    entry.durationDays = DEFAULT_DURATION;
  }
  if (unreadDates) {
    warn(
      'Some rows have no Exported value and the file is from another version of this chart, so their Start and Finish were not read.',
    );
  }
  for (const row of groupRows) {
    const group = groupOfRow.get(row);
    const values = rowValues.get(row);
    const reference = values.exported ?? (group.base && revisionMatches ? baseCells.phases.get(group.id) : null);
    if (!reference) continue;
    const edited =
      (hasValue(values.start) && values.start.value !== reference.start) ||
      (hasValue(values.finish) && values.finish.value !== reference.finish) ||
      (hasValue(values.days) && values.days.value !== reference.days);
    if (edited) {
      warn(`Row ${row.number} "${group.name}" is a group. Its dates come from its tasks, so the change was ignored.`);
    }
  }
  if (failed()) return null;

  const usedGroupIds = new Set(all.map((entry) => entry.groupId));
  const liveGroups = groups.filter((group) => group.row || usedGroupIds.has(group.id));
  const removedGroups = groups.filter((group) => group.base && !liveGroups.includes(group)).map((group) => group.base.name);

  const sequence = rows
    .map((row) => groupOfRow.get(row)?.id ?? entryOfRow.get(row)?.groupId ?? null)
    .filter((id) => id !== null);
  const runs = sequence.filter((id, position) => id !== sequence[position - 1]);
  const outline =
    new Set(runs).size === runs.length &&
    entries.every((entry) => {
      const parent = entry.parentId === null ? null : allById.get(entry.parentId);
      return !parent?.row || parent.row.number < entry.row.number;
    });
  const keepsBaseOrder = base !== null && !outline;
  if (keepsBaseOrder) warn('The rows are not in outline order. Task and group order was kept as it was.');
  const liveIds = liveGroups.map((group) => group.id);
  const fileGroupIds = [...new Set(sequence)].filter((id) => liveIds.includes(id));
  const baseGroupIds = (base?.phases ?? []).map((phase) => phase.id).filter((id) => liveIds.includes(id));
  const groupOrder = keepsBaseOrder
    ? [...baseGroupIds, ...fileGroupIds.filter((id) => !baseGroupIds.includes(id))]
    : mergeOrder(fileGroupIds, baseGroupIds);
  const siblingKey = (entry) => JSON.stringify([entry.groupId, entry.parentId]);
  const fileLists = groupedBy(entries, siblingKey);
  const baseOrder = (base?.tasks ?? []).filter((task) => allById.has(task.id)).map((task) => allById.get(task.id));
  const baseLists = groupedBy(baseOrder, siblingKey);
  const siblingLists = new Map(
    [...new Set([...fileLists.keys(), ...baseLists.keys()])].map((key) => {
      const fileList = fileLists.get(key) ?? [];
      const baseList = baseLists.get(key) ?? [];
      return [
        key,
        keepsBaseOrder ? [...baseList, ...fileList.filter((entry) => !entry.base)] : mergeOrder(fileList, baseList),
      ];
    }),
  );
  const arrayKept =
    base !== null &&
    entries.every((entry) => entry.base) &&
    [...siblingLists].every(([key, list]) => sameList(list, baseLists.get(key) ?? []));
  const branch = (entry) => [
    entry,
    ...(siblingLists.get(JSON.stringify([entry.groupId, entry.id])) ?? []).flatMap(branch),
  ];
  const ordered = arrayKept
    ? baseOrder
    : groupOrder.flatMap((groupId) => (siblingLists.get(JSON.stringify([groupId, null])) ?? []).flatMap(branch));

  const phases = groupOrder.map((id) => {
    const group = groupById(id);
    return { id: group.id, name: group.name, color: group.color, gapRows: group.gapRows };
  });
  const chartId = base?.id ?? (projectId === '' ? freshId(ID_PREFIXES.chart) : projectId);
  const chartOf = (list) => ({
    format: CHART_FORMAT,
    version: CHART_VERSION,
    id: chartId,
    title,
    projectStart,
    skipWeekends,
    phases,
    tasks: list,
    linkBends: keptBends(base?.linkBends ?? {}, list),
  });
  let tasks = ordered.map(taskRecord);

  let leaves;
  try {
    leaves = topologicalOrder(leafDependencyGraph(tasks));
  } catch (error) {
    if (!(error instanceof DependencyCycleError)) throw error;
    const loop = findLoop(leafDependencyGraph(tasks), error.taskIds).map((id) => allById.get(id));
    const loopLabel = (entry) => {
      if (entry.number !== null) return `#${entry.number} ${entry.name}`;
      return entry.row ? `row ${entry.row.number} ${entry.name}` : entry.name;
    };
    fail(`These links loop: ${[...loop, loop[0]].map(loopLabel).join(', ')}. Remove one of them.`);
    return null;
  }

  const editing = entries.filter((entry) => entry.startEdit !== null);
  const leafRank = new Map(leaves.map((leaf, rank) => [leaf.id, rank]));
  const summaryEdits = editing
    .filter((entry) => index.hasChildren(entry.id))
    .sort((left, right) => depths.get(left) - depths.get(right));
  const leafEdits = editing
    .filter((entry) => !index.hasChildren(entry.id))
    .sort((left, right) => leafRank.get(left.id) - leafRank.get(right.id));
  for (const entry of [...summaryEdits, ...leafEdits]) {
    const isSummary = index.hasChildren(entry.id);
    const withPin = (pin) => tasks.map((task) => (task.id === entry.id ? { ...task, startNoEarlierThan: pin } : task));
    const current = scheduleChart(chartOf(tasks));
    const bare = scheduleChart(chartOf(withPin(null)));
    const natural = bare.tasks.get(entry.id).start;
    const typed = calendar.snapForward(dayFromIso(entry.startEdit));
    const typedDate = formatDate(entry.startEdit);
    const naturalText = formatDate(isoFromDay(natural));
    const pin = typed > natural ? isoFromDay(typed) : null;
    if (typed < natural) {
      const outcome = current.tasks.get(entry.id).start === natural ? 'It stays on' : 'It moves to';
      const driver = entry.dependsOn
        .map((id) => allById.get(id))
        .find((predecessor) => calendar.snapForward(bare.tasks.get(predecessor.id).end) === natural);
      if (isSummary) {
        warn(`${rowLabel(entry)}: Start ${typedDate} is earlier than its subtasks allow. ${outcome} ${naturalText}.`);
      } else if (natural === bare.projectStart) {
        warn(
          `${rowLabel(entry)}: Start ${typedDate} is before the project start. ${outcome} ${naturalText}. Change the Project row's Start to move the whole plan.`,
        );
      } else {
        const hint = driver ? ` Shorten or unlink ${linkLabel(driver)} to move it.` : '';
        warn(`${rowLabel(entry)}: Start ${typedDate} is earlier than its links allow. ${outcome} ${naturalText}.${hint}`);
      }
    }
    tasks = withPin(pin);
    if (isSummary && pin !== null) {
      const after = scheduleChart(chartOf(tasks));
      const leafIds = index.leafIdsOf(entry.id);
      const moved = leafIds.filter((id) => after.tasks.get(id).start !== current.tasks.get(id).start).length;
      warn(
        `${rowLabel(entry)} now starts no earlier than ${formatDate(pin)}. ${moved} of ${leafIds.length} subtasks moved.`,
      );
    }
  }

  const chart = parseChart(chartOf(tasks));
  const finalTasks = new Map(chart.tasks.map((task) => [task.id, task]));
  const survivors = (base?.tasks ?? []).filter((task) => finalTasks.has(task.id));
  const resultCells = computedCells(chart);
  const span = (cells, id) => {
    const taskSpan = cells.schedule.tasks.get(id);
    return `${taskSpan.start}:${taskSpan.end}`;
  };
  return {
    chart,
    summary: {
      baselineMatched: base !== null,
      revisionMatches,
      changed: survivors.filter((task) => !sameTask(task, finalTasks.get(task.id))).map((task) => finalTasks.get(task.id).name),
      added: entries.filter((entry) => !entry.base).map((entry) => entry.name),
      removed: removing ? missing.map((task) => task.name) : [],
      missing: missing.map((task) => task.name),
      removedGroups,
      moved: survivors.filter((task) => span(baseCells, task.id) !== span(resultCells, task.id)).length,
      finish: finishOf(chart),
      unchanged: base !== null && serializeChart(chart) === serializeChart(base),
      dateOrder: dates.order,
      dateOrderGuessed: dates.guessed,
    },
  };
};

export const importChartCsv = ({
  text,
  baseline = null,
  baselineRevision = null,
  locale,
  filename = null,
  removeMissing = null,
  newId,
  today = isoFromDay(todayDay()),
}) => {
  const report = { errors: [], warnings: [] };
  const outcome = build({ text, baseline, baselineRevision, locale, filename, removeMissing, newId, today }, report);
  const warnings = [...new Set(report.warnings)];
  const errors = [...new Set(report.errors)];
  if (errors.length > 0 || outcome === null) return { chart: null, errors, warnings, summary: null };
  return { chart: outcome.chart, errors, warnings, summary: outcome.summary };
};
