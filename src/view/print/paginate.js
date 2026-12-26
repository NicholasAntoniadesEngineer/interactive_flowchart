const isGroup = (entry) => entry.row.kind === 'phase';

export const paginateRows = ({ rows, heightOf, continuationOf, firstCapacity, capacity }) => {
  const pages = [];
  let current = [];
  let used = 0;
  let limit = firstCapacity;

  const startPage = () => {
    pages.push(current);
    current = [];
    used = 0;
    limit = capacity;
  };

  const place = (entry, height) => {
    current.push(entry);
    used += height;
  };

  for (const row of rows) {
    const height = heightOf(row);
    if (current.length > 0 && used + height > limit) {
      const carried = current.length > 1 && isGroup(current.at(-1)) ? current.pop() : null;
      startPage();
      if (carried) place(carried, heightOf(carried.row));
    }
    if (current.length === 0 && row.kind === 'task') {
      const continuation = continuationOf(row);
      place({ row: continuation, continued: true, oversize: false }, heightOf(continuation));
    }
    const oversize = used + height > limit;
    place({ row, continued: false, oversize }, height);
    if (oversize) startPage();
  }
  if (current.length > 0) pages.push(current);
  return pages;
};
