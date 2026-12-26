export class NoticeBoard {
  #handlers = new Map();
  #notices = [];
  #onChange;

  constructor(onChange) {
    this.#onChange = onChange;
  }

  get notices() {
    return this.#notices;
  }

  post({ tone, title, message, scope = 'session', actions = [] }) {
    const id = crypto.randomUUID();
    this.#handlers.set(id, new Map(actions.map((action) => [action.id, action.run])));
    this.#notices = [
      ...this.#notices,
      {
        id,
        tone,
        title,
        message,
        scope,
        actions: actions.map(({ id: actionId, label }) => ({ id: actionId, label })),
      },
    ];
    this.#onChange();
    return id;
  }

  postError(title, error, scope = 'session') {
    return this.post({
      tone: 'error',
      title,
      message: error instanceof Error ? error.message : String(error),
      scope,
    });
  }

  dismiss(noticeId) {
    this.#handlers.delete(noticeId);
    this.#notices = this.#notices.filter((notice) => notice.id !== noticeId);
    this.#onChange();
  }

  async resolve(noticeId, actionId) {
    const run = this.#handlers.get(noticeId)?.get(actionId);
    this.dismiss(noticeId);
    await run?.();
  }

  clearWhere(predicate) {
    for (const notice of this.#notices.filter(predicate)) this.#handlers.delete(notice.id);
    this.#notices = this.#notices.filter((notice) => !predicate(notice));
    this.#onChange();
  }
}
