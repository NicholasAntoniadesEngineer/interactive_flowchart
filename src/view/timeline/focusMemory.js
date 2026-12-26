export const rememberFocus = (host) => {
  const active = document.activeElement;
  return active && host.contains(active) ? (active.dataset?.focusKey ?? null) : null;
};

export const restoreFocus = (host, focusKey) => {
  if (!focusKey) return;
  host
    .querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`)
    ?.focus({ preventScroll: true });
};
