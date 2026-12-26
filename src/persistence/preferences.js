const PREFERENCES_KEY = 'waterfall:preferences';

export class PreferencesError extends Error {
  constructor(problem) {
    super(problem);
    this.name = 'PreferencesError';
  }
}

export class Preferences {
  #storage;
  #defaults;

  constructor(storage, defaults) {
    this.#storage = storage;
    this.#defaults = Object.freeze({ ...defaults });
  }

  read() {
    const text = this.#storage.getItem(PREFERENCES_KEY);
    if (text === null) return this.#defaults;
    let stored;
    try {
      stored = JSON.parse(text);
    } catch {
      this.#storage.removeItem(PREFERENCES_KEY);
      return this.#defaults;
    }
    return Object.fromEntries(
      Object.entries(this.#defaults).map(([key, fallback]) => [
        key,
        typeof stored?.[key] === typeof fallback ? stored[key] : fallback,
      ]),
    );
  }

  write(patch) {
    try {
      this.#storage.setItem(PREFERENCES_KEY, JSON.stringify({ ...this.read(), ...patch }));
    } catch (error) {
      throw new PreferencesError(error.message);
    }
  }
}
