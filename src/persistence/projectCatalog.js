import { parseChartText, serializeChart } from '../domain/chartSchema.js';
import { sha256Hex } from './digest.js';

export const PROJECTS_DIRECTORY = 'projects/';
const CATALOG_FILE = 'index.json';
const CATALOG_FORMAT = 'waterfall-catalog';
const CATALOG_VERSION = 1;
const PROJECT_FILE_PATTERN = /^[a-z0-9][a-z0-9-]*\.json$/;

export class CatalogError extends Error {
  constructor(path, problem) {
    super(`${path}: ${problem}`);
    this.name = 'CatalogError';
  }
}

const ETAG_HEADER = 'ETag';

const fetchFile = async (url, path) => {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new CatalogError(path, `HTTP ${response.status}`);
  return { text: await response.text(), etag: response.headers.get(ETAG_HEADER) };
};

const parseCatalog = (text, path) => {
  let catalog;
  try {
    catalog = JSON.parse(text);
  } catch (error) {
    throw new CatalogError(path, `not valid JSON (${error.message})`);
  }
  if (catalog?.format !== CATALOG_FORMAT || catalog.version !== CATALOG_VERSION) {
    throw new CatalogError(path, `expected format "${CATALOG_FORMAT}" version ${CATALOG_VERSION}`);
  }
  if (!Array.isArray(catalog.projects)) throw new CatalogError(path, 'projects must be a list');
  for (const file of catalog.projects) {
    if (typeof file !== 'string' || !PROJECT_FILE_PATTERN.test(file)) {
      throw new CatalogError(path, `invalid project file name "${file}"`);
    }
  }
  return catalog.projects;
};

export const projectPath = (file) => `${PROJECTS_DIRECTORY}${file}`;

const rejectDuplicateIds = (projects) => {
  const seen = new Map();
  return projects.map((project) => {
    const earlier = seen.get(project.chart.id);
    if (earlier) {
      return Promise.reject(
        new CatalogError(
          projectPath(project.file),
          `chart id "${project.chart.id}" is already used by ${projectPath(earlier)}`,
        ),
      );
    }
    seen.set(project.chart.id, project.file);
    return Promise.resolve(project);
  });
};

export const chartRevision = (chart) => sha256Hex(serializeChart(chart));

export const loadProject = async (file, baseUrl) => {
  const path = projectPath(file);
  const { text, etag } = await fetchFile(new URL(path, baseUrl), path);
  let chart;
  try {
    chart = parseChartText(text);
  } catch (error) {
    throw new CatalogError(path, error.message);
  }
  return { file, chart, revision: await chartRevision(chart), etag };
};

export const loadRepositoryProjects = async (baseUrl) => {
  const catalogPath = projectPath(CATALOG_FILE);
  const files = parseCatalog(
    (await fetchFile(new URL(catalogPath, baseUrl), catalogPath)).text,
    catalogPath,
  );
  const loaded = await Promise.allSettled(files.map((file) => loadProject(file, baseUrl)));
  const outcomes = await Promise.allSettled([
    ...rejectDuplicateIds(loaded.filter((o) => o.status === 'fulfilled').map((o) => o.value)),
    ...loaded.filter((o) => o.status === 'rejected').map((o) => Promise.reject(o.reason)),
  ]);
  return {
    projects: outcomes.filter((outcome) => outcome.status === 'fulfilled').map((o) => o.value),
    failures: outcomes.filter((outcome) => outcome.status === 'rejected').map((o) => o.reason),
  };
};
