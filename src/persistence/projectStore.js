import { parseChartText, serializeChart } from '../domain/chartSchema.js';
import { projectPath } from './projectCatalog.js';

export const STORE_KINDS = Object.freeze({ files: 'files', cloud: 'cloud' });
export const STORE_PROBE_PATH = '__store__';
export const STORE_PROBE = Object.freeze({ format: 'waterfall-store', version: 1 });
export const CLOUD_COLLECTION = 'projects';

const HTTP_CONFLICT = 409;
const JSON_SUFFIX = '.json';
const ETAG_HEADER = 'ETag';
const MATCH_HEADER = 'If-Match';
const JSON_TYPE = 'application/json';

export class ProjectStoreError extends Error {
  constructor(file, problem) {
    super(`${projectPath(file)}: ${problem}`);
    this.name = 'ProjectStoreError';
    this.file = file;
  }
}

export class ProjectConflictError extends Error {
  constructor(file, base) {
    super(`${projectPath(file)} changed on disk`);
    this.name = 'ProjectConflictError';
    this.file = file;
    this.base = base;
  }
}

const requireBase = (file, base) => {
  if (typeof base !== 'string' || base === '') throw new ProjectStoreError(file, 'no saved version to compare');
  return base;
};

export const cloudDocumentId = (file) => {
  if (!file.endsWith(JSON_SUFFIX)) throw new ProjectStoreError(file, 'not a .json project file');
  return file.slice(0, -JSON_SUFFIX.length);
};

export const createFileStore = ({ baseUrl, fetchImpl }) =>
  Object.freeze({
    kind: STORE_KINDS.files,
    overrides: async () => ({ overrides: new Map(), failures: [] }),
    watch: null,
    async write(file, chart, base) {
      const response = await fetchImpl(new URL(projectPath(file), baseUrl), {
        method: 'PUT',
        cache: 'no-store',
        headers: { 'Content-Type': JSON_TYPE, [MATCH_HEADER]: requireBase(file, base) },
        body: serializeChart(chart),
      });
      if (response.status === HTTP_CONFLICT) {
        throw new ProjectConflictError(file, response.headers.get(ETAG_HEADER));
      }
      if (!response.ok) throw new ProjectStoreError(file, `not saved (HTTP ${response.status})`);
      return requireBase(file, response.headers.get(ETAG_HEADER));
    },
  });

const parseOverride = (file, data) => {
  if (typeof data?.chart !== 'string' || typeof data.base !== 'string') {
    throw new ProjectStoreError(file, 'saved copy is missing its chart or base');
  }
  try {
    return {
      chart: parseChartText(data.chart),
      base: data.base,
      writer: typeof data.writer === 'string' ? data.writer : null,
      savedAt: typeof data.savedAt === 'string' ? data.savedAt : null,
    };
  } catch (error) {
    throw new ProjectStoreError(file, `saved copy is unreadable (${error.message})`);
  }
};

const CHANGE_TYPES = Object.freeze(['added', 'modified']);

export const fileOfCloudDocument = (documentId) => `${documentId}${JSON_SUFFIX}`;

export const createCloudStore = ({ db, now, writer }) => {
  if (typeof writer !== 'string' || writer === '') throw new TypeError('A cloud store needs a writer id');
  const collection = () => db.collection(CLOUD_COLLECTION);
  const documentOf = (file) => collection().doc(cloudDocumentId(file));
  return Object.freeze({
    kind: STORE_KINDS.cloud,
    watch({ onChange, onError }) {
      return collection().onSnapshot(
        (snapshot) => {
          for (const change of snapshot.docChanges()) {
            const { doc } = change;
            if (!CHANGE_TYPES.includes(change.type) || doc.metadata.hasPendingWrites) continue;
            const file = fileOfCloudDocument(doc.id);
            let saved;
            try {
              saved = parseOverride(file, doc.data());
            } catch (error) {
              onError(error);
              continue;
            }
            if (saved.writer !== writer) onChange(file, saved);
          }
        },
        (error) => onError(new Error(`Live updates stopped (${error.code})`)),
      );
    },
    async overrides(projects) {
      const outcomes = await Promise.allSettled(
        projects.map(async ({ file }) => {
          const snapshot = await documentOf(file).get();
          return snapshot.exists ? [file, parseOverride(file, snapshot.data())] : null;
        }),
      );
      return {
        overrides: new Map(
          outcomes.filter((outcome) => outcome.status === 'fulfilled' && outcome.value).map((o) => o.value),
        ),
        failures: outcomes.filter((outcome) => outcome.status === 'rejected').map((outcome) => outcome.reason),
      };
    },
    async write(file, chart, base) {
      await documentOf(file).set({
        chart: serializeChart(chart),
        base: requireBase(file, base),
        savedAt: now().toISOString(),
        writer,
      });
      return base;
    },
  });
};

const isStoreProbe = (probe) => probe?.format === STORE_PROBE.format && probe.version === STORE_PROBE.version;

export const openProjectStore = async ({ baseUrl, host, fetchImpl }) => {
  if (typeof host.claude?.use === 'function') {
    const db = await host.claude.use('db');
    return db ? createCloudStore({ db, now: () => new Date(), writer: crypto.randomUUID() }) : null;
  }
  const response = await fetchImpl(new URL(STORE_PROBE_PATH, baseUrl), { cache: 'no-store' });
  if (!response.ok) return null;
  const text = await response.text();
  let probe;
  try {
    probe = JSON.parse(text);
  } catch {
    return null;
  }
  return isStoreProbe(probe) ? createFileStore({ baseUrl, fetchImpl }) : null;
};
