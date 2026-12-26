import { CHART_FORMAT, CHART_VERSION } from '../src/domain/chart.js';

export const ONE_WEEK = 5;
export const TWO_DAYS = 2;
export const THREE_DAYS = 3;

export const buildTask = (overrides) => ({
  id: 'task',
  phaseId: 'phase-a',
  parentId: null,
  name: 'Task',
  owner: '',
  durationDays: ONE_WEEK,
  startNoEarlierThan: null,
  dependsOn: [],
  status: 'not-started',
  progressPercent: 0,
  milestone: false,
  notes: '',
  cost: '',
  ...overrides,
});

export const buildChart = (tasks, overrides = {}) => ({
  format: CHART_FORMAT,
  version: CHART_VERSION,
  id: 'chart-test',
  title: 'Test chart',
  projectStart: '2026-11-16',
  skipWeekends: true,
  phases: [
    { id: 'phase-a', name: 'Phase A', color: '#3a6ff7', gapRows: 0 },
    { id: 'phase-b', name: 'Phase B', color: '#0f9d8a', gapRows: 0 },
  ],
  tasks,
  linkBends: {},
  ...overrides,
});

export class MemoryStorage {
  #entries = new Map();

  get length() {
    return this.#entries.size;
  }

  key(index) {
    return [...this.#entries.keys()][index] ?? null;
  }

  getItem(key) {
    return this.#entries.get(key) ?? null;
  }

  setItem(key, value) {
    this.#entries.set(key, String(value));
  }

  removeItem(key) {
    this.#entries.delete(key);
  }
}
