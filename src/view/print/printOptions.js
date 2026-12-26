export const PAPERS = Object.freeze([
  { id: 'a4', label: 'A4', shortMillimetres: 210, longMillimetres: 297 },
  { id: 'a3', label: 'A3', shortMillimetres: 297, longMillimetres: 420 },
  { id: 'letter', label: 'Letter', shortMillimetres: 215.9, longMillimetres: 279.4 },
]);

export const ORIENTATIONS = Object.freeze([
  { id: 'landscape', label: 'Landscape' },
  { id: 'portrait', label: 'Portrait' },
]);

export const CONTENTS = Object.freeze([
  { id: 'timeline', label: 'Timeline', timeline: true, taskList: false },
  { id: 'tasks', label: 'Task list', timeline: false, taskList: true },
  { id: 'both', label: 'Both', timeline: true, taskList: true },
]);

export const DEFAULT_PRINT_OPTIONS = Object.freeze({
  paper: 'a4',
  orientation: 'landscape',
  content: 'both',
  notes: true,
  completed: true,
});

const QUERY_KEY = 'print';
const TRUE_VALUES = Object.freeze(['1', 'true', 'yes']);
const FALSE_VALUES = Object.freeze(['0', 'false', 'no']);

const optionById = (options, id, kind) => {
  const option = options.find((candidate) => candidate.id === id);
  if (!option) throw new RangeError(`Unknown ${kind} "${id}"`);
  return option;
};

export const paperOf = (options) => optionById(PAPERS, options.paper, 'paper');

export const contentOf = (options) => optionById(CONTENTS, options.content, 'content');

export const pageSizeOf = (options) => {
  const paper = paperOf(options);
  optionById(ORIENTATIONS, options.orientation, 'orientation');
  return options.orientation === 'landscape'
    ? { width: paper.longMillimetres, height: paper.shortMillimetres }
    : { width: paper.shortMillimetres, height: paper.longMillimetres };
};

const flagFrom = (params, key, fallback) => {
  if (!params.has(key)) return fallback;
  const value = params.get(key).toLowerCase();
  if (TRUE_VALUES.includes(value)) return true;
  if (FALSE_VALUES.includes(value)) return false;
  throw new RangeError(`Unknown ${key} "${value}"`);
};

const choiceFrom = (params, key, options, fallback) => {
  if (!params.has(key)) return fallback;
  return optionById(options, params.get(key), key).id;
};

export const printQueryOptions = (search) => {
  const params = new URLSearchParams(search);
  if (!params.has(QUERY_KEY)) return null;
  const paperParam = params.get(QUERY_KEY);
  return Object.freeze({
    paper: paperParam ? optionById(PAPERS, paperParam, 'paper').id : DEFAULT_PRINT_OPTIONS.paper,
    orientation: choiceFrom(params, 'orientation', ORIENTATIONS, DEFAULT_PRINT_OPTIONS.orientation),
    content: choiceFrom(params, 'content', CONTENTS, DEFAULT_PRINT_OPTIONS.content),
    notes: flagFrom(params, 'notes', DEFAULT_PRINT_OPTIONS.notes),
    completed: flagFrom(params, 'completed', DEFAULT_PRINT_OPTIONS.completed),
  });
};
