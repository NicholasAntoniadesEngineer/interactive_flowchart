export const reconcileChildren = (host, elements) => {
  const keep = new Set(elements);
  for (const child of [...host.children]) {
    if (!keep.has(child)) child.remove();
  }
  let cursor = host.firstElementChild;
  for (const element of elements) {
    if (element === cursor) {
      cursor = cursor.nextElementSibling;
    } else {
      host.insertBefore(element, cursor);
    }
  }
};
