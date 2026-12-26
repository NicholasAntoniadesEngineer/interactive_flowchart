import { serializeChart } from '../domain/chartSchema.js';

const REPOSITORY_PREFIX = 'repository:';
const LOCAL_PREFIX = 'local:';

export const repositoryKey = (file) => `${REPOSITORY_PREFIX}${file}`;
export const localKey = (chartId) => `${LOCAL_PREFIX}${chartId}`;

export class DocumentNotFoundError extends Error {
  constructor(key) {
    super(`No chart "${key}"`);
    this.name = 'DocumentNotFoundError';
  }
}

const sameContent = (left, right) => serializeChart(left) === serializeChart(right);

const statusFor = (draft, project) => {
  if (!draft) return 'repository';
  return draft.origin.revision === project.revision ? 'draft' : 'conflict';
};

const SAVING = 'saving';
const SAVED = 'saved';

export class DocumentLibrary {
  #drafts;
  #repository = new Map();
  #storeKind = null;

  constructor(drafts) {
    this.#drafts = drafts;
  }

  attachStore(kind) {
    if (typeof kind !== 'string' || kind === '') throw new TypeError('A project store needs a kind');
    this.#storeKind = kind;
  }

  get storeKind() {
    return this.#storeKind;
  }

  setRepositoryProjects(projects) {
    this.#repository = new Map(projects.map((project) => [project.file, project]));
  }

  replaceProject(project) {
    if (!this.#repository.has(project.file)) throw new DocumentNotFoundError(repositoryKey(project.file));
    this.#repository.set(project.file, project);
  }

  replaceProjectChart(file, chart) {
    const project = this.#repository.get(file);
    if (!project) throw new DocumentNotFoundError(repositoryKey(file));
    this.#repository.set(file, { ...project, chart });
  }

  promotableDrafts() {
    const { records } = this.#drafts.list();
    return records.filter((record) => {
      if (record.origin.kind !== 'repository') return false;
      const project = this.#repository.get(record.origin.file);
      return project !== undefined && record.origin.revision === project.revision;
    });
  }

  repositoryProject(file) {
    return this.#repository.get(file) ?? null;
  }

  repositoryFileForChart(chartId) {
    return [...this.#repository.values()].find((project) => project.chart.id === chartId)?.file ?? null;
  }

  entries() {
    const { records, failures } = this.#drafts.list();
    const draftsByKey = new Map(records.map((record) => [record.documentKey, record]));
    const repositoryEntries = [...this.#repository.values()].map((project) => {
      const key = repositoryKey(project.file);
      const draft = draftsByKey.get(key) ?? null;
      return {
        key,
        title: (draft?.chart ?? project.chart).title,
        kind: 'repository',
        hasDraft: draft !== null,
      };
    });
    const localEntries = records
      .filter((record) => record.origin.kind === 'local')
      .toSorted((left, right) => left.chart.title.localeCompare(right.chart.title))
      .map((record) => ({
        key: record.documentKey,
        title: record.chart.title,
        kind: 'local',
        hasDraft: false,
      }));
    const orphans = records.filter(
      (record) => record.origin.kind === 'repository' && !this.#repository.has(record.origin.file),
    );
    return { library: [...repositoryEntries, ...localEntries], failures, orphans };
  }

  firstKey() {
    return this.entries().library[0]?.key ?? null;
  }

  has(key) {
    return this.entries().library.some((entry) => entry.key === key);
  }

  resolve(key) {
    if (key.startsWith(REPOSITORY_PREFIX)) return this.#resolveRepository(key);
    if (key.startsWith(LOCAL_PREFIX)) return this.#resolveLocal(key);
    throw new DocumentNotFoundError(key);
  }

  #resolveRepository(key) {
    const file = key.slice(REPOSITORY_PREFIX.length);
    const project = this.repositoryProject(file);
    if (!project) throw new DocumentNotFoundError(key);
    let draft = this.#drafts.read(key);
    if (draft && sameContent(draft.chart, project.chart)) {
      this.#drafts.remove(key);
      draft = null;
    }
    return {
      chart: draft?.chart ?? project.chart,
      origin: draft?.origin ?? { kind: 'repository', file, revision: project.revision },
      document: {
        key,
        kind: 'repository',
        file,
        status: draft || !this.#storeKind ? statusFor(draft, project) : SAVED,
        savedAt: draft?.savedAt ?? null,
        store: this.#storeKind,
      },
    };
  }

  #resolveLocal(key) {
    const record = this.#drafts.read(key);
    if (!record) throw new DocumentNotFoundError(key);
    return {
      chart: record.chart,
      origin: record.origin,
      document: { key, kind: 'local', file: null, status: 'local', savedAt: record.savedAt, store: null },
    };
  }

  save(document, origin, chart) {
    if (document.kind === 'local') {
      const record = this.#drafts.write(document.key, chart, origin);
      return { ...document, status: 'local', savedAt: record.savedAt };
    }
    if (this.#storeKind) {
      this.replaceProjectChart(document.file, chart);
      this.#drafts.remove(document.key);
      return { ...document, status: SAVING };
    }
    const project = this.repositoryProject(document.file);
    if (sameContent(chart, project.chart)) {
      this.#drafts.remove(document.key);
      return { ...document, status: 'repository', savedAt: null };
    }
    const record = this.#drafts.write(document.key, chart, origin);
    return { ...document, status: statusFor(record, project), savedAt: record.savedAt };
  }

  keepDraft(document, origin, chart) {
    const record = this.#drafts.write(document.key, chart, origin);
    return { ...document, status: statusFor(record, this.repositoryProject(document.file)), savedAt: record.savedAt };
  }

  remove(documentKey) {
    this.#drafts.remove(documentKey);
  }

  removeStorageKey(storageKey) {
    this.#drafts.removeStorageKey(storageKey);
  }
}
