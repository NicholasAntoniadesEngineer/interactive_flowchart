import { parseCsv } from '../persistence/csvText.js';
import { cleanCell } from '../persistence/csvValues.js';

const CSV_EXTENSION = '.csv';
const CSV_MEDIA_TYPES = Object.freeze(['text/csv', 'application/csv', 'text/comma-separated-values']);
const TYPE_HEADER = 'type';
const ID_HEADER = 'id';
const PROJECT_TYPE = 'project';
const SHOWN_NAMES = 3;
const SHOWN_WARNINGS = 6;
const LIST_SEPARATOR = ', ';

export const isCsvFile = (file) =>
  file.name.toLowerCase().endsWith(CSV_EXTENSION) || CSV_MEDIA_TYPES.includes(file.type);

export const csvProjectId = (text) => {
  const { rows } = parseCsv(text);
  const header = rows.find((row) => row.cells.some((cell) => cleanCell(cell).toLowerCase() === TYPE_HEADER));
  if (!header) return null;
  const headers = header.cells.map((cell) => cleanCell(cell).toLowerCase());
  const typeColumn = headers.indexOf(TYPE_HEADER);
  const idColumn = headers.indexOf(ID_HEADER);
  if (idColumn === -1) return null;
  const project = rows.find(
    (row) => row !== header && cleanCell(row.cells[typeColumn] ?? '').toLowerCase() === PROJECT_TYPE,
  );
  const id = project ? cleanCell(project.cells[idColumn] ?? '') : '';
  return id === '' ? null : id;
};

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const namesOf = (names) =>
  names.length <= SHOWN_NAMES
    ? names.join(LIST_SEPARATOR)
    : `${names.slice(0, SHOWN_NAMES).join(LIST_SEPARATOR)} and ${names.length - SHOWN_NAMES} more`;

const listLine = (label, names) => (names.length === 0 ? null : `${label} ${plural(names.length, 'task')}: ${namesOf(names)}.`);

export const importSummaryText = ({ summary, warnings }) => {
  const kept = summary.missing.filter((name) => !summary.removed.includes(name));
  const lines = [
    summary.revisionMatches === false ? 'This file was exported from an earlier version of this chart.' : null,
    listLine('Changes', summary.changed),
    listLine('Adds', summary.added),
    listLine('Removes', summary.removed),
    listLine('Keeps, though not in the file,', kept),
    summary.removedGroups?.length > 0 ? `Removes ${plural(summary.removedGroups.length, 'empty group')}: ${namesOf(summary.removedGroups)}.` : null,
    summary.moved > 0 ? `${plural(summary.moved, 'task')} ${summary.moved === 1 ? 'changes' : 'change'} dates.` : null,
    summary.finish ? `Finish: ${summary.finish}.` : null,
    ...warnings.slice(0, SHOWN_WARNINGS),
    warnings.length > SHOWN_WARNINGS ? `${plural(warnings.length - SHOWN_WARNINGS, 'more warning')}.` : null,
  ];
  return lines.filter(Boolean).join('\n');
};

export const importErrorText = (errors) =>
  [...errors.slice(0, SHOWN_WARNINGS), errors.length > SHOWN_WARNINGS ? `${plural(errors.length - SHOWN_WARNINGS, 'more problem')}.` : null]
    .filter(Boolean)
    .join('\n');
