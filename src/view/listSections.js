import { html } from './dom.js';
import { reconcileChildren } from './reconcile.js';

const SECTION_CLASS = 'list-section';
const SECTION_ROLE = 'rowgroup';

export const sectionRows = (rows) => {
  const sections = [];
  for (const row of rows) {
    if (row.kind === 'phase') sections.push({ id: row.id, rows: [row] });
    else if (sections.length === 0) throw new RangeError(`Task row ${row.id} comes before any group row`);
    else sections.at(-1).rows.push(row);
  }
  return sections;
};

export const createListSections = (host) => {
  let hosts = new Map();

  return Object.freeze({
    mount(rows, elementOf) {
      const next = new Map();
      const sections = sectionRows(rows).map((section) => {
        const element = hosts.get(section.id) ?? html('div', { class: SECTION_CLASS, role: SECTION_ROLE });
        next.set(section.id, element);
        reconcileChildren(element, section.rows.map(elementOf));
        return element;
      });
      hosts = next;
      reconcileChildren(host, sections);
    },
    clear() {
      hosts = new Map();
    },
  });
};
