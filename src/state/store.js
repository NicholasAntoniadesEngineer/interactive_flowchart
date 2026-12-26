export class Store extends EventTarget {
  #state;

  constructor(initialState) {
    super();
    this.#state = Object.freeze({ ...initialState });
  }

  get state() {
    return this.#state;
  }

  update(patch) {
    this.#state = Object.freeze({ ...this.#state, ...patch });
    this.dispatchEvent(new Event('change'));
  }

  subscribe(listener) {
    const handler = () => listener(this.#state);
    this.addEventListener('change', handler);
    return () => this.removeEventListener('change', handler);
  }
}
