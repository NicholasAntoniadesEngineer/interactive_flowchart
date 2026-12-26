export class History {
  #past = [];
  #future = [];
  #limit;

  constructor(limit) {
    this.#limit = limit;
  }

  record(label, before) {
    this.#past.push({ label, chart: before });
    if (this.#past.length > this.#limit) this.#past.shift();
    this.#future = [];
  }

  undo(current) {
    const entry = this.#past.pop();
    if (!entry) return null;
    this.#future.push({ label: entry.label, chart: current });
    return entry;
  }

  redo(current) {
    const entry = this.#future.pop();
    if (!entry) return null;
    this.#past.push({ label: entry.label, chart: current });
    return entry;
  }

  clear() {
    this.#past = [];
    this.#future = [];
  }

  get undoLabel() {
    return this.#past.at(-1)?.label ?? null;
  }

  get redoLabel() {
    return this.#future.at(-1)?.label ?? null;
  }
}
