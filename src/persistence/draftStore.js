import { parseChart } from '../domain/chartSchema.js';

const KEY_PREFIX = 'waterfall:draft:';
const ORIGIN_KINDS = Object.freeze(['repository', 'local']);

export class DraftStoreError extends Error {
  constructor(storageKey, problem) {
    super(problem);
    this.name = 'DraftStoreError';
    this.storageKey = storageKey;
  }
}

const parseOrigin = (origin, storageKey) => {
  if (!ORIGIN_KINDS.includes(origin?.kind)) {
    throw new DraftStoreError(storageKey, `${storageKey}: unknown origin`);
  }
  if (origin.kind === 'local') return { kind: 'local' };
  if (typeof origin.file !== 'string' || typeof origin.revision !== 'string') {
    throw new DraftStoreError(storageKey, `${storageKey}: repository origin needs file and revision`);
  }
  return { kind: 'repository', file: origin.file, revision: origin.revision };
};

const parseRecord = (text, storageKey) => {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new DraftStoreError(storageKey, `${storageKey}: not valid JSON (${error.message})`);
  }
  if (typeof raw?.savedAt !== 'string') {
    throw new DraftStoreError(storageKey, `${storageKey}: missing savedAt`);
  }
  let chart;
  try {
    chart = parseChart(raw.chart);
  } catch (error) {
    throw new DraftStoreError(storageKey, `${storageKey}: ${error.message}`);
  }
  return {
    documentKey: storageKey.slice(KEY_PREFIX.length),
    chart,
    origin: parseOrigin(raw.origin, storageKey),
    savedAt: raw.savedAt,
  };
};

export class DraftStore {
  #storage;

  constructor(storage) {
    this.#storage = storage;
  }

  #storageKeys() {
    return Array.from({ length: this.#storage.length }, (_, index) => this.#storage.key(index)).filter(
      (key) => key.startsWith(KEY_PREFIX),
    );
  }

  list() {
    const records = [];
    const failures = [];
    for (const storageKey of this.#storageKeys()) {
      try {
        records.push(parseRecord(this.#storage.getItem(storageKey), storageKey));
      } catch (error) {
        failures.push(
          error instanceof DraftStoreError ? error : new DraftStoreError(storageKey, error.message),
        );
      }
    }
    return { records, failures };
  }

  read(documentKey) {
    const storageKey = `${KEY_PREFIX}${documentKey}`;
    const text = this.#storage.getItem(storageKey);
    return text === null ? null : parseRecord(text, storageKey);
  }

  write(documentKey, chart, origin) {
    const storageKey = `${KEY_PREFIX}${documentKey}`;
    const record = { chart, origin, savedAt: new Date().toISOString() };
    try {
      this.#storage.setItem(storageKey, JSON.stringify(record));
    } catch (error) {
      throw new DraftStoreError(storageKey, error.message);
    }
    return { documentKey, ...record };
  }

  remove(documentKey) {
    this.#storage.removeItem(`${KEY_PREFIX}${documentKey}`);
  }

  removeStorageKey(storageKey) {
    if (storageKey.startsWith(KEY_PREFIX)) this.#storage.removeItem(storageKey);
  }
}
