export class ProjectSaver {
  #store;
  #onSaved;
  #onFailed;
  #bases = new Map();
  #queued = new Map();
  #runs = new Map();

  constructor(store, { onSaved, onFailed }) {
    if (typeof store?.write !== 'function') throw new TypeError('A project saver needs a store');
    if (typeof onSaved !== 'function' || typeof onFailed !== 'function') {
      throw new TypeError('A project saver needs onSaved and onFailed callbacks');
    }
    this.#store = store;
    this.#onSaved = onSaved;
    this.#onFailed = onFailed;
  }

  setBase(file, base) {
    this.#bases.set(file, base);
  }

  baseOf(file) {
    return this.#bases.get(file) ?? null;
  }

  isBusy(file) {
    return this.#runs.has(file);
  }

  save(file, chart) {
    this.#queued.set(file, chart);
    if (!this.#runs.has(file)) this.#runs.set(file, this.#drain(file));
    return this.#runs.get(file);
  }

  settled(file) {
    return this.#runs.get(file) ?? Promise.resolve();
  }

  async #drain(file) {
    let failure = null;
    let latest = null;
    while (this.#queued.has(file) && failure === null) {
      latest = this.#queued.get(file);
      this.#queued.delete(file);
      try {
        this.#bases.set(file, await this.#store.write(file, latest, this.#bases.get(file)));
      } catch (error) {
        failure = error;
        latest = this.#queued.get(file) ?? latest;
        this.#queued.delete(file);
      }
    }
    this.#runs.delete(file);
    if (failure === null) this.#onSaved(file);
    else this.#onFailed(file, latest, failure);
  }
}
