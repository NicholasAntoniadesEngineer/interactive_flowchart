import { isoFromDay, todayDay } from '../domain/calendar.js';
import { removeTasks } from '../domain/bulkEdits.js';
import {
  createChart,
  createId,
  createPhase,
  createTask,
  findPhase,
  findTask,
  nextPhaseColor,
  tasksInPhase,
} from '../domain/chart.js';
import { addPhase, addTask, moveTask, placeTask, placeTaskInNewGroup, removePhase } from '../domain/chartEdits.js';
import { parseChart, serializeChart } from '../domain/chartSchema.js';
import { indexTasks } from '../domain/hierarchy.js';
import { copyTasks, pasteTasks, tasksFromText } from '../domain/taskClipboard.js';
import { DECLINED_SAVE, chartFile, exportFilename, readChartFile } from '../persistence/fileTransfer.js';
import { chartRevision, loadProject, loadRepositoryProjects, projectPath } from '../persistence/projectCatalog.js';
import { csvDelimiterFor, csvFilename, exportChartCsv, importChartCsv } from '../persistence/chartCsv.js';
import { CSV_ENCODINGS, decodeCsvBytes } from '../persistence/csvText.js';
import { ProjectConflictError, STORE_KINDS } from '../persistence/projectStore.js';
import { History } from '../state/history.js';
import { Store } from '../state/store.js';
import { buildRows } from '../view/timeline/rowLayout.js';
import { DEFAULT_ZOOM } from '../view/timeline/timeScale.js';
import {
  DEFAULT_COLUMN_SIZES,
  normalizeColumnSizes,
  withPixelsPerDay,
  withTableWidth,
} from './columnSizes.js';
import { collapsedAfterReveal, requireCollapsibleIds } from './collapsible.js';
import { DocumentLibrary, localKey, repositoryKey } from './documentLibrary.js';
import { DEFAULT_MOBILE_PANE, normalizeMobilePane, requireMobilePane } from './mobilePane.js';
import { DEFAULT_COLLAPSED_PANELS, normalizeCollapsedPanels, togglePanelIn } from './panels.js';
import { NoticeBoard } from './notices.js';
import { csvProjectId, importErrorText, importSummaryText, isCsvFile } from './csvImport.js';
import { ProjectSaver } from './projectSaver.js';
import { NO_EXTENT, ROW_SCALE_DEFAULT, clampRowScale, extendedTimeline, normalizeRowScale } from './rowScale.js';
import {
  anchorTaskId,
  extendTaskSelection,
  mergeTaskSelection,
  phaseSelection,
  pruneSelection,
  selectedTaskIds,
  selectionForRow,
  selectionRow,
  taskSelection,
} from './selection.js';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings.js';
import { isPhoneShell, requireShellClass } from './shellClass.js';

const HISTORY_LIMIT = 200;
const DRAFT_STATUSES = Object.freeze(['draft', 'conflict']);
const CSV_MEDIA_TYPE = 'text/csv';
const UNTITLED_CHART = 'Untitled chart';
const NEW_TASK_NAME = 'New task';
const COPY_SUFFIX = ' copy';
const ROW_INDEX_HEIGHT = 1;
const TASK_PLACEMENT_KEYS = Object.freeze(['parentId', 'afterTaskId']);
const PLACEMENT_KEYS = Object.freeze([...TASK_PLACEMENT_KEYS, 'phaseId']);
const ADD_TASK_KEYS = Object.freeze([...PLACEMENT_KEYS, 'select']);
const HOME_SCREEN_NOTICE = 'Add to Home Screen to keep charts in this browser';

export const PREFERENCE_DEFAULTS = Object.freeze({
  zoomId: DEFAULT_ZOOM,
  showCritical: true,
  showNames: true,
  showGrid: true,
  rowScale: ROW_SCALE_DEFAULT,
  lastDocumentKey: '',
  mobilePane: DEFAULT_MOBILE_PANE,
  collapsedPanels: DEFAULT_COLLAPSED_PANELS,
  columnSizes: DEFAULT_COLUMN_SIZES,
  homeScreenNoticeShown: false,
  ...DEFAULT_SETTINGS,
});

const groupName = (chart) => `Group ${chart.phases.length + 1}`;

const describeTaskCount = (count) => (count === 1 ? '1 task' : `${count} tasks`);

const requireTaskRequest = (request) => {
  const unknown = Object.keys(request).find((key) => !ADD_TASK_KEYS.includes(key));
  if (unknown !== undefined) throw new RangeError(`Unknown add task option "${unknown}"`);
  const placements = PLACEMENT_KEYS.filter((key) => request[key] !== undefined);
  if (placements.length > 1) throw new RangeError(`Pass one placement, not ${placements.join(' and ')}`);
  if (request.select !== undefined && typeof request.select !== 'boolean') {
    throw new TypeError('The select option must be true or false');
  }
  return request;
};

const requireSwitch = (label, value) => {
  if (typeof value !== 'boolean') throw new TypeError(`${label} must be true or false`);
};

export class Session {
  #store;
  #history = new History(HISTORY_LIMIT);
  #library;
  #preferences;
  #confirmChoice;
  #baseUrl;
  #origin = null;
  #notices;
  #reportedStorageKeys = new Set();
  #keepStorage;
  #isStandalone;
  #storageRequested = false;
  #projectStore;
  #saver;
  #saveFile;
  #writeClipboard;
  #locale;

  constructor({ drafts, preferences, confirmChoice, baseUrl, keepStorage, isStandalone, projectStore, saveFile, writeClipboard, locale }) {
    if (typeof locale !== 'string' || locale === '') throw new TypeError('A session needs a locale');
    this.#locale = locale;
    if (typeof keepStorage !== 'function' || typeof isStandalone !== 'function' || typeof saveFile !== 'function') {
      throw new TypeError('A session needs keepStorage, isStandalone and saveFile functions');
    }
    this.#saveFile = saveFile;
    if (typeof writeClipboard !== 'function') throw new TypeError('A session needs a writeClipboard function');
    this.#writeClipboard = writeClipboard;
    if (projectStore !== null && typeof projectStore?.write !== 'function') {
      throw new TypeError('A session needs a project store or null');
    }
    this.#library = new DocumentLibrary(drafts);
    this.#projectStore = projectStore;
    this.#saver = projectStore
      ? new ProjectSaver(projectStore, {
          onSaved: (file) => this.#projectSaved(file),
          onFailed: (file, chart, error) => this.#projectNotSaved(file, chart, error),
        })
      : null;
    this.#preferences = preferences;
    this.#confirmChoice = confirmChoice;
    this.#baseUrl = baseUrl;
    this.#keepStorage = keepStorage;
    this.#isStandalone = isStandalone;
    this.#notices = new NoticeBoard(() => this.#store?.update({ notices: this.#notices.notices }));
    const stored = preferences.read();
    this.#store = new Store({
      chart: null,
      document: null,
      library: [],
      selection: null,
      clipboard: null,
      recentTaskId: null,
      collapsedIds: new Set(),
      zoomId: stored.zoomId,
      showCritical: stored.showCritical,
      showNames: stored.showNames,
      showGrid: stored.showGrid,
      rowScale: normalizeRowScale(stored.rowScale),
      timelineExtent: NO_EXTENT,
      mobilePane: normalizeMobilePane(stored.mobilePane),
      collapsedPanels: normalizeCollapsedPanels(stored.collapsedPanels),
      shellClass: null,
      chartDetailsOpen: false,
      history: { undoLabel: null, redoLabel: null },
      notices: [],
      settings: normalizeSettings(stored),
      settingsOpen: false,
      printOpen: false,
      columnSizes: normalizeColumnSizes(stored.columnSizes),
    });
    this.actions = Object.freeze(this.#buildActions());
  }

  get store() {
    return this.#store;
  }

  async start() {
    await this.#loadRepository();
    this.#refreshLibrary();
    const { lastDocumentKey } = this.#preferences.read();
    const key = this.#library.has(lastDocumentKey) ? lastDocumentKey : this.#library.firstKey();
    if (key) this.#open(key);
    else this.#createLocal(this.#blankChart());
  }

  async #loadRepository() {
    try {
      const { projects, failures } = await loadRepositoryProjects(this.#baseUrl);
      for (const failure of failures) this.#notices.postError('Project not loaded', failure);
      this.#library.setRepositoryProjects(this.#projectStore ? await this.#withStore(projects) : projects);
    } catch (error) {
      this.#notices.postError('Repository projects unavailable', error);
    }
    if (!this.#projectStore) return;
    this.#promoteDrafts();
    if (this.#projectStore.watch) this.#watchStore();
  }

  #watchStore() {
    this.#projectStore.watch({
      onChange: (file, saved) => this.#remoteChange(file, saved),
      onError: (error) => this.#notices.postError('Live updates stopped', error),
    });
  }

  #remoteChange(file, saved) {
    const project = this.#library.repositoryProject(file);
    if (!project || serializeChart(project.chart) === serializeChart(saved.chart)) return;
    if (this.#saver.isBusy(file)) {
      this.#notices.post({
        tone: 'warning',
        title: 'Edited on another device',
        message: `${projectPath(file)} changed elsewhere while this one was saving. This version was kept.`,
      });
      return;
    }
    this.#library.replaceProjectChart(file, saved.chart);
    this.#refreshLibrary();
    const { document, selection } = this.#store.state;
    if (document?.kind !== 'repository' || document.file !== file || document.status !== 'saved') return;
    this.#history.clear();
    this.#store.update({
      chart: saved.chart,
      selection: pruneSelection(selection, saved.chart),
      document: { ...document, savedAt: saved.savedAt ?? document.savedAt },
      history: this.#historyState(),
    });
    this.#notices.post({ tone: 'info', title: 'Updated from another device', scope: 'document' });
  }

  async #withStore(projects) {
    const store = this.#projectStore;
    this.#library.attachStore(store.kind);
    const { overrides, failures } = await store.overrides(projects);
    for (const failure of failures) this.#notices.postError('Saved copy not loaded', failure);
    return projects.map((project) => {
      this.#saver.setBase(project.file, store.kind === STORE_KINDS.files ? project.etag : project.revision);
      const override = overrides.get(project.file);
      if (!override || serializeChart(override.chart) === serializeChart(project.chart)) return project;
      if (override.base !== project.revision) this.#postNewerFile(project);
      return { ...project, chart: override.chart };
    });
  }

  #postNewerFile(project) {
    this.#notices.post({
      tone: 'warning',
      title: 'Published plan changed',
      message: `${projectPath(project.file)} changed after your last save. Showing your saved edits.`,
      actions: [
        {
          id: 'use-file',
          label: 'Discard current changes and load published version',
          run: () => this.#replaceWithFile(project.file, project.chart),
        },
      ],
    });
  }

  #replaceWithFile(file, chart) {
    this.#library.replaceProjectChart(file, chart);
    this.#saver.save(file, chart);
    this.#reopenIfShowing(file);
  }

  #reopenIfShowing(file) {
    this.#refreshLibrary();
    const { document } = this.#store.state;
    if (document?.kind === 'repository' && document.file === file) this.#open(document.key);
  }

  #promoteDrafts() {
    const promoted = this.#library.promotableDrafts();
    for (const record of promoted) {
      this.#library.replaceProjectChart(record.origin.file, record.chart);
      this.#library.remove(record.documentKey);
      this.#saver.save(record.origin.file, record.chart);
    }
    if (promoted.length === 0) return;
    this.#notices.post({
      tone: 'info',
      title: 'Browser edits saved',
      message: `Saved to ${promoted.map((record) => projectPath(record.origin.file)).join(', ')}.`,
    });
  }

  #projectSaved(file) {
    const { document } = this.#store.state;
    if (document?.kind !== 'repository' || document.file !== file || this.#saver.isBusy(file)) return;
    this.#store.update({ document: { ...document, status: 'saved', savedAt: new Date().toISOString() } });
  }

  #projectNotSaved(file, chart, error) {
    const project = this.#library.repositoryProject(file);
    const origin = { kind: 'repository', file, revision: project.revision };
    const document = this.#documentFor(file);
    let kept;
    try {
      kept = this.#library.keepDraft(document, origin, chart);
    } catch (draftError) {
      this.#notices.postError('Edits not saved anywhere', draftError);
    }
    if (kept && this.#store.state.document?.key === kept.key) this.#store.update({ document: kept });
    this.#refreshLibrary();
    if (error instanceof ProjectConflictError) this.#postChangedOnDisk(file, error);
    else this.#notices.postError('Not saved to the project. Edits kept in this browser', error);
  }

  #documentFor(file) {
    const { document } = this.#store.state;
    if (document?.kind === 'repository' && document.file === file) return document;
    return { key: repositoryKey(file), kind: 'repository', file, status: 'draft', savedAt: null, store: null };
  }

  #postChangedOnDisk(file, error) {
    this.#notices.post({
      tone: 'warning',
      title: 'File changed on disk',
      message: `${projectPath(file)} was changed outside the planner. Your edits are kept in this browser.`,
      actions: [
        { id: 'load-file', label: 'Load the file', run: () => this.#reloadProject(file) },
        {
          id: 'keep-mine',
          label: 'Keep mine',
          run: () => {
            this.#saver.setBase(file, error.base);
            this.#promoteDraftOf(file);
          },
        },
      ],
    });
  }

  #promoteDraftOf(file) {
    const key = repositoryKey(file);
    const draft = this.#library.resolve(key);
    this.#library.replaceProjectChart(file, draft.chart);
    this.#library.remove(key);
    this.#saver.save(file, draft.chart);
    this.#reopenIfShowing(file);
  }

  async #reloadProject(file) {
    let project;
    try {
      project = await loadProject(file, this.#baseUrl);
    } catch (error) {
      this.#notices.postError('File not loaded', error);
      return;
    }
    this.#library.replaceProject(project);
    this.#saver.setBase(file, project.etag);
    this.#library.remove(repositoryKey(file));
    this.#reopenIfShowing(file);
  }

  #remember(patch) {
    try {
      this.#preferences.write(patch);
    } catch (error) {
      this.#notices.postError('Preferences not saved', error);
    }
  }

  #refreshLibrary() {
    const { library, failures, orphans } = this.#library.entries();
    for (const failure of failures) this.#reportDraftFailure(failure);
    for (const orphan of orphans) this.#reportOrphan(orphan);
    this.#store.update({ library });
  }

  #reportDraftFailure(failure) {
    if (this.#reportedStorageKeys.has(failure.storageKey)) return;
    this.#reportedStorageKeys.add(failure.storageKey);
    this.#notices.post({
      tone: 'error',
      title: 'Draft unreadable',
      message: failure.message,
      actions: [
        {
          id: 'remove',
          label: 'Remove draft',
          run: () => {
            this.#library.removeStorageKey(failure.storageKey);
            this.#refreshLibrary();
          },
        },
      ],
    });
  }

  #reportOrphan(record) {
    if (this.#reportedStorageKeys.has(record.documentKey)) return;
    this.#reportedStorageKeys.add(record.documentKey);
    this.#notices.post({
      tone: 'warning',
      title: 'Draft without repository file',
      message: `${projectPath(record.origin.file)} is no longer listed. "${record.chart.title}" is kept here.`,
      actions: [
        {
          id: 'keep',
          label: 'Keep as local chart',
          run: () => {
            this.#library.remove(record.documentKey);
            this.#createLocal({ ...record.chart, id: createId('chart') });
          },
        },
        {
          id: 'delete',
          label: 'Delete draft',
          run: () => {
            this.#library.remove(record.documentKey);
            this.#refreshLibrary();
          },
        },
      ],
    });
  }

  async #confirmDestructive({ title, message, verb }) {
    const choice = await this.#confirmChoice({
      title,
      message,
      choices: [
        { id: 'cancel', label: 'Cancel', tone: 'default' },
        { id: 'confirm', label: verb, tone: 'danger' },
      ],
    });
    return choice === 'confirm';
  }

  #open(key) {
    const resolved = this.#library.resolve(key);
    this.#origin = resolved.origin;
    this.#history.clear();
    this.#notices.clearWhere((notice) => notice.scope === 'document');
    this.#store.update({
      chart: resolved.chart,
      document: resolved.document,
      selection: null,
      recentTaskId: null,
      collapsedIds: new Set(),
      timelineExtent: NO_EXTENT,
      history: this.#historyState(),
    });
    this.#remember({ lastDocumentKey: key });
    if (resolved.document.status === 'conflict') this.#postConflict(resolved.document);
  }

  #postConflict(document) {
    this.#notices.post({
      tone: 'warning',
      title: 'Repository changed',
      message: `${projectPath(document.file)} changed after this draft was started.`,
      scope: 'document',
      actions: [
        { id: 'use-repository', label: 'Use repository', run: () => this.#discardDraft() },
        { id: 'keep-draft', label: 'Keep draft', run: () => this.#rebaseDraft() },
      ],
    });
  }

  #rebaseDraft() {
    const project = this.#library.repositoryProject(this.#store.state.document.file);
    this.#origin = { ...this.#origin, revision: project.revision };
    this.#persist(this.#store.state.chart);
  }

  async #discardDraft() {
    const { document, chart } = this.#store.state;
    if (document.kind !== 'repository' || !DRAFT_STATUSES.includes(document.status)) return;
    const confirmed = await this.#confirmDestructive({
      title: 'Discard draft',
      message: `Local edits to "${chart.title}" are removed.`,
      verb: 'Discard',
    });
    if (!confirmed) return;
    this.#library.remove(document.key);
    this.#refreshLibrary();
    this.#open(document.key);
  }

  #historyState() {
    return { undoLabel: this.#history.undoLabel, redoLabel: this.#history.redoLabel };
  }

  #persist(chart, patch = {}) {
    const { document } = this.#store.state;
    try {
      const saved = this.#library.save(document, this.#origin, chart);
      this.#store.update({ ...patch, chart, document: saved, history: this.#historyState() });
      if (saved.status === 'saving') this.#saver.save(document.file, chart);
      this.#requestStorage();
    } catch (error) {
      this.#store.update({ ...patch, chart, history: this.#historyState() });
      this.#notices.postError('Draft not saved', error);
    }
    this.#refreshLibrary();
  }

  async #requestStorage() {
    if (this.#storageRequested || !isPhoneShell(this.#store.state.shellClass)) return;
    this.#storageRequested = true;
    let kept;
    try {
      kept = await this.#keepStorage();
    } catch (error) {
      this.#notices.postError('Storage not kept', error);
      return;
    }
    if (kept || this.#isStandalone()) return;
    if (this.#preferences.read().homeScreenNoticeShown) return;
    this.#remember({ homeScreenNoticeShown: true });
    this.#notices.post({
      tone: 'info',
      title: HOME_SCREEN_NOTICE,
      actions: [{ id: 'export', label: 'Export', run: () => this.#exportChart() }],
    });
  }

  #commit(label, nextChart, patch) {
    let validated;
    try {
      validated = parseChart(nextChart);
    } catch (error) {
      this.#notices.postError(`${label} failed`, error);
      return false;
    }
    this.#history.record(label, this.#store.state.chart);
    this.#persist(validated, patch);
    return true;
  }

  #edit(label, transform) {
    let next;
    try {
      next = transform(this.#store.state.chart);
    } catch (error) {
      this.#notices.postError(`${label} failed`, error);
      return;
    }
    if (next !== this.#store.state.chart) this.#commit(label, next);
  }

  #moveTask(taskId, transform) {
    const before = this.#store.state.chart;
    this.#edit('Move task', transform);
    const { chart, collapsedIds } = this.#store.state;
    if (chart === before) return;
    const shown = collapsedAfterReveal(chart, collapsedIds, taskId);
    if (shown.length !== collapsedIds.size) this.#store.update({ collapsedIds: new Set(shown) });
  }

  #restore(entry) {
    if (!entry) return;
    this.#persist(entry.chart);
    const { selection, chart } = this.#store.state;
    this.#store.update({ selection: pruneSelection(selection, chart) });
  }

  #blankChart() {
    const chart = createChart({
      title: UNTITLED_CHART,
      projectStart: isoFromDay(todayDay()),
    });
    const phase = createPhase({ name: groupName(chart), color: nextPhaseColor(chart) });
    const task = createTask({ phaseId: phase.id, name: NEW_TASK_NAME });
    return { ...chart, phases: [phase], tasks: [task] };
  }

  #createLocal(chart) {
    const key = localKey(chart.id);
    try {
      this.#library.save({ key, kind: 'local' }, { kind: 'local' }, chart);
    } catch (error) {
      this.#notices.postError('Chart not saved', error);
      return;
    }
    this.#refreshLibrary();
    this.#open(key);
    this.#requestStorage();
  }

  #placementFor(request) {
    const { chart, selection } = this.#store.state;
    for (const key of TASK_PLACEMENT_KEYS) {
      if (request[key] === undefined) continue;
      if (!findTask(chart, request[key])) throw new RangeError(`Unknown task "${request[key]}"`);
      return { [key]: request[key] };
    }
    if (request.phaseId !== undefined) {
      if (!findPhase(chart, request.phaseId)) throw new RangeError(`Unknown group "${request.phaseId}"`);
      return { phaseId: request.phaseId };
    }
    const anchorId = anchorTaskId(selection);
    if (anchorId && findTask(chart, anchorId)) return { parentId: anchorId };
    if (selection?.kind === 'phase') return { phaseId: selection.id };
    return { phaseId: chart.phases.at(-1)?.id ?? null };
  }

  #addTask(request) {
    const { chart, collapsedIds } = this.#store.state;
    const placement = this.#placementFor(requireTaskRequest(request));
    let next = chart;
    let phaseId = placement.phaseId ?? null;
    if (!placement.parentId && !placement.afterTaskId && !phaseId) {
      const phase = createPhase({ name: groupName(chart), color: nextPhaseColor(chart) });
      next = addPhase(next, phase);
      phaseId = phase.id;
    }
    const relativeId = placement.parentId ?? placement.afterTaskId;
    const task = createTask({
      phaseId: phaseId ?? findTask(chart, relativeId).phaseId,
      parentId: placement.parentId ?? null,
      name: NEW_TASK_NAME,
    });
    const expanded = new Set(collapsedIds);
    expanded.delete(task.phaseId);
    if (relativeId) {
      const anchorIds = placement.parentId ? [placement.parentId] : [];
      for (const id of [...anchorIds, ...indexTasks(chart.tasks).ancestorIdsOf(relativeId)]) expanded.delete(id);
    }
    this.#commit('Add task', addTask(next, task, placement.afterTaskId ?? null), {
      collapsedIds: expanded,
      recentTaskId: task.id,
      ...(request.select ? { selection: taskSelection([task.id]), chartDetailsOpen: false } : {}),
    });
  }

  #copyTasks(taskIds) {
    const { chart } = this.#store.state;
    const present = taskIds.filter((taskId) => findTask(chart, taskId));
    if (present.length === 0) return null;
    const clipboard = copyTasks(chart, present);
    this.#store.update({ clipboard });
    this.#writeClipboard(clipboard.text).catch((error) =>
      this.#notices.post({
        tone: 'warning',
        title: 'Copied in the planner only',
        message: `Other apps cannot paste these tasks. ${error.message}`,
      }),
    );
    return clipboard;
  }

  #cutTasks(taskIds) {
    const clipboard = this.#copyTasks(taskIds);
    if (!clipboard) return null;
    const label = `Cut ${describeTaskCount(clipboard.tasks.length)}`;
    const rootIds = clipboard.tasks.filter((task) => task.parentId === null).map((task) => task.id);
    this.#commit(label, removeTasks(this.#store.state.chart, rootIds), { selection: null });
    return clipboard;
  }

  #pasteTarget(chart, afterTaskId) {
    if (afterTaskId !== undefined) {
      if (!findTask(chart, afterTaskId)) throw new RangeError(`Unknown task "${afterTaskId}"`);
      return { chart, target: { afterTaskId } };
    }
    const { selection } = this.#store.state;
    const anchorId = anchorTaskId(selection);
    if (anchorId && findTask(chart, anchorId)) return { chart, target: { afterTaskId: anchorId } };
    if (selection?.kind === 'phase' && findPhase(chart, selection.id)) {
      return { chart, target: { phaseId: selection.id } };
    }
    const last = chart.phases.at(-1);
    if (last) return { chart, target: { phaseId: last.id } };
    const phase = createPhase({ name: groupName(chart), color: nextPhaseColor(chart) });
    return { chart: addPhase(chart, phase), target: { phaseId: phase.id } };
  }

  #pasteTasks(clipboard, afterTaskId) {
    const { chart: before, collapsedIds } = this.#store.state;
    const { chart: prepared, target } = this.#pasteTarget(before, afterTaskId);
    const label = `Paste ${describeTaskCount(clipboard.tasks.length)}`;
    let pasted;
    try {
      pasted = pasteTasks(prepared, clipboard, target, createId);
    } catch (error) {
      this.#notices.postError(`${label} failed`, error);
      return false;
    }
    const [firstId] = pasted.rootIds;
    const placed = findTask(pasted.chart, firstId);
    const expanded = new Set(collapsedIds);
    expanded.delete(placed.phaseId);
    for (const id of indexTasks(pasted.chart.tasks).ancestorIdsOf(firstId)) expanded.delete(id);
    return this.#commit(label, pasted.chart, {
      collapsedIds: expanded,
      recentTaskId: firstId,
      selection: taskSelection(pasted.rootIds),
      chartDetailsOpen: false,
    });
  }

  #pasteText(text) {
    const { clipboard } = this.#store.state;
    if (clipboard && text === clipboard.text) return this.#pasteTasks(clipboard);
    const fromText = tasksFromText(text);
    if (!fromText) return false;
    return this.#pasteTasks(fromText);
  }

  #addPhase() {
    const { chart } = this.#store.state;
    const phase = createPhase({ name: groupName(chart), color: nextPhaseColor(chart) });
    this.#commit('Add group', addPhase(chart, phase), {
      selection: phaseSelection(phase.id),
      chartDetailsOpen: false,
    });
  }

  async #deleteTasks(taskIds) {
    const { chart } = this.#store.state;
    const tasks = taskIds.map((taskId) => findTask(chart, taskId)).filter(Boolean);
    if (tasks.length === 0) return;
    const [first] = tasks;
    const label = tasks.length === 1 ? 'Delete task' : `Delete ${describeTaskCount(tasks.length)}`;
    const confirmed = await this.#confirmDestructive({
      title: label,
      message:
        tasks.length === 1
          ? `"${first.name}", its subtasks and their links.`
          : 'The selected tasks, their subtasks and their links.',
      verb: 'Delete',
    });
    if (!confirmed) return;
    const current = this.#store.state.chart;
    const remaining = tasks.map((task) => task.id).filter((taskId) => findTask(current, taskId));
    this.#commit(label, removeTasks(current, remaining), { selection: null });
  }

  async #deletePhase(phaseId) {
    const { chart } = this.#store.state;
    const phase = findPhase(chart, phaseId);
    if (!phase) return;
    const confirmed = await this.#confirmDestructive({
      title: 'Delete group',
      message: `"${phase.name}" and ${describeTaskCount(tasksInPhase(chart, phaseId).length)}.`,
      verb: 'Delete',
    });
    if (!confirmed) return;
    this.#commit('Delete group', removePhase(this.#store.state.chart, phaseId), { selection: null });
  }

  #visibleRows() {
    const { chart, collapsedIds } = this.#store.state;
    return buildRows(chart, collapsedIds, ROW_INDEX_HEIGHT);
  }

  #visibleTaskIds() {
    return this.#visibleRows()
      .filter((row) => row.kind === 'task')
      .map((row) => row.id);
  }

  #selectRelative(offset) {
    const rows = this.#visibleRows();
    if (rows.length === 0) return;
    const current = selectionRow(this.#store.state.selection);
    const index = rows.findIndex((row) => row.kind === current?.kind && row.id === current?.id);
    const target =
      index < 0
        ? rows[offset > 0 ? 0 : rows.length - 1]
        : rows[Math.min(rows.length - 1, Math.max(0, index + offset))];
    this.#select(selectionForRow(target));
  }

  #selectTask(taskId, { extend = false, range = false } = {}) {
    const { selection } = this.#store.state;
    this.#select(extendTaskSelection(selection, taskId, { extend, range }, this.#visibleTaskIds()));
  }

  #select(selection) {
    this.#store.update({ selection, chartDetailsOpen: false });
  }

  async #importFiles(files) {
    for (const file of files) {
      try {
        if (isCsvFile(file)) await this.#importCsv(file);
        else await this.#importChart(await readChartFile(file));
      } catch (error) {
        this.#notices.postError(`${file.name} not imported`, error);
      }
    }
  }

  #existingKeyFor(chartId) {
    const repositoryFile = this.#library.repositoryFileForChart(chartId);
    if (repositoryFile) return repositoryKey(repositoryFile);
    return this.#library.has(localKey(chartId)) ? localKey(chartId) : null;
  }

  async #importChart(chart) {
    const existingKey = this.#existingKeyFor(chart.id);
    if (!existingKey) {
      this.#createLocal(chart);
      return;
    }
    const choice = await this.#confirmChoice({
      title: 'Chart already here',
      message: `"${chart.title}" has the same id as an existing chart.`,
      choices: [
        { id: 'cancel', label: 'Cancel', tone: 'default' },
        { id: 'copy', label: 'Import copy', tone: 'default' },
        { id: 'replace', label: 'Replace', tone: 'primary' },
      ],
    });
    if (choice === 'copy') this.#createLocal({ ...chart, id: createId('chart') });
    if (choice !== 'replace') return;
    this.#open(existingKey);
    this.#commit('Import', chart);
  }

  #csvTarget(projectId) {
    const { document, chart } = this.#store.state;
    if (projectId === null) return document ? { key: document.key, chart } : null;
    const key = this.#existingKeyFor(projectId);
    if (!key) return null;
    return { key, chart: key === document?.key ? chart : this.#library.resolve(key).chart };
  }

  async #importCsv(file) {
    const { text, encoding } = decodeCsvBytes(await file.arrayBuffer());
    const target = this.#csvTarget(csvProjectId(text));
    const baseline = target?.chart ?? null;
    const baselineRevision = baseline ? await chartRevision(baseline) : null;
    const run = (removeMissing) =>
      importChartCsv({
        text,
        baseline,
        baselineRevision,
        locale: this.#locale,
        filename: file.name,
        removeMissing,
        newId: createId,
      });
    const result = run(null);
    if (result.errors.length > 0) {
      this.#notices.post({ tone: 'error', title: `${file.name} not imported`, message: importErrorText(result.errors) });
      return;
    }
    const warnings =
      encoding === CSV_ENCODINGS.windows1252
        ? ['The file was not saved as UTF-8. Accented letters may be wrong.', ...result.warnings]
        : result.warnings;
    const { summary } = result;
    if (summary.unchanged) {
      this.#notices.post({ tone: 'info', title: `No changes in ${file.name}` });
      return;
    }
    const removable = summary.missing.length > 0 && !summary.revisionMatches;
    const choices = summary.baselineMatched
      ? [
          { id: 'cancel', label: 'Cancel', tone: 'default' },
          { id: 'copy', label: 'Import copy', tone: 'default' },
          ...(removable
            ? [{ id: 'update-remove', label: `Update and remove ${summary.missing.length}`, tone: 'danger' }]
            : []),
          { id: 'update', label: 'Update', tone: 'primary' },
        ]
      : [
          { id: 'cancel', label: 'Cancel', tone: 'default' },
          { id: 'import', label: 'Import', tone: 'primary' },
        ];
    const choice = await this.#confirmChoice({
      title: summary.baselineMatched ? `Update "${baseline.title}" from ${file.name}` : `Import ${file.name}`,
      message: importSummaryText({ summary, warnings }),
      choices,
    });
    if (choice === 'import') this.#createLocal(result.chart);
    if (choice === 'copy') this.#createLocal({ ...result.chart, id: createId('chart') });
    if (choice !== 'update' && choice !== 'update-remove') return;
    const chart = choice === 'update-remove' ? run(true).chart : result.chart;
    if (this.#store.state.document?.key !== target.key) this.#open(target.key);
    this.#commit('Import CSV', chart);
  }

  async #exportCsv() {
    const { chart } = this.#store.state;
    const text = exportChartCsv(chart, {
      delimiter: csvDelimiterFor(this.#locale),
      revision: await chartRevision(chart),
    });
    await this.#offerFile({ filename: csvFilename(chart, this.#origin), text, mediaType: CSV_MEDIA_TYPE });
  }

  async #exportChart() {
    const { chart, document } = this.#store.state;
    const filename = exportFilename(chart, this.#origin);
    if (!(await this.#offerFile(chartFile(chart, filename)))) return;
    if (document.kind === 'repository' && !this.#projectStore) {
      this.#notices.post({
        tone: 'info',
        title: `Exported ${filename}`,
        message: `Replace ${projectPath(filename)} in the repository and commit to publish.`,
      });
    }
  }

  async #offerFile(file) {
    try {
      await this.#saveFile(file);
      return true;
    } catch (error) {
      if (error?.code !== DECLINED_SAVE) this.#notices.postError(`${file.filename} not exported`, error);
      return false;
    }
  }

  #duplicateChart() {
    const { chart } = this.#store.state;
    this.#createLocal({ ...chart, id: createId('chart'), title: `${chart.title}${COPY_SUFFIX}` });
  }

  async #deleteLocalChart() {
    const { chart, document } = this.#store.state;
    if (document.kind !== 'local') return;
    const confirmed = await this.#confirmDestructive({
      title: 'Delete chart',
      message: `"${chart.title}" is removed from this browser.`,
      verb: 'Delete',
    });
    if (!confirmed) return;
    this.#library.remove(document.key);
    this.#refreshLibrary();
    const next = this.#library.firstKey();
    if (next) this.#open(next);
    else this.#createLocal(this.#blankChart());
  }

  #updateSettings(patch) {
    const settings = normalizeSettings({ ...this.#store.state.settings, ...patch });
    this.#remember(settings);
    this.#store.update({ settings });
  }

  #updateColumnSizes(columnSizes) {
    this.#remember({ columnSizes });
    this.#store.update({ columnSizes });
  }

  #buildActions() {
    const update = (patch) => this.#store.update(patch);
    const state = () => this.#store.state;
    return {
      selectTask: (taskId, modifiers) => this.#selectTask(taskId, modifiers),
      selectTasks: (taskIds, { extend = false } = {}) =>
        this.#select(mergeTaskSelection(state().selection, taskIds, extend)),
      selectAllTasks: () => this.#select(taskSelection(this.#visibleTaskIds())),
      selectPhase: (phaseId) => this.#select(phaseSelection(phaseId)),
      clearSelection: () => this.#select(null),
      openChartDetails: () => update({ selection: null, chartDetailsOpen: true }),
      closeChartDetails: () => update({ chartDetailsOpen: false }),
      selectRelative: (offset) => this.#selectRelative(offset),
      toggleCollapsed: (id) => {
        const collapsed = new Set(state().collapsedIds);
        if (!collapsed.delete(id)) collapsed.add(id);
        update({ collapsedIds: collapsed });
      },
      setCollapsed: (ids) => update({ collapsedIds: requireCollapsibleIds(state().chart, ids) }),
      setShellClass: (shellClass) => {
        if (requireShellClass(shellClass) !== state().shellClass) update({ shellClass });
      },
      setZoom: (zoomId) => {
        this.#remember({ zoomId });
        update({ zoomId });
      },
      setShowCritical: (showCritical) => {
        this.#remember({ showCritical });
        update({ showCritical });
      },
      setShowNames: (showNames) => {
        requireSwitch('Show names', showNames);
        this.#remember({ showNames });
        update({ showNames });
      },
      setShowGrid: (showGrid) => {
        requireSwitch('Show grid', showGrid);
        this.#remember({ showGrid });
        update({ showGrid });
      },
      setRowScale: (scale) => {
        const rowScale = clampRowScale(scale);
        if (rowScale === state().rowScale) return;
        this.#remember({ rowScale });
        update({ rowScale });
      },
      extendTimeline: (side, days) => update({ timelineExtent: extendedTimeline(state().timelineExtent, side, days) }),
      setMobilePane: (pane) => {
        const mobilePane = requireMobilePane(pane);
        this.#remember({ mobilePane });
        update({ mobilePane });
      },
      togglePanel: (panel) => {
        const collapsedPanels = togglePanelIn(state().collapsedPanels, panel);
        this.#remember({ collapsedPanels });
        update({ collapsedPanels });
      },
      edit: (label, transform) => this.#edit(label, transform),
      moveTask: (taskId, step) => this.#moveTask(taskId, (chart) => moveTask(chart, taskId, step)),
      placeTask: (taskId, target) =>
        this.#moveTask(taskId, (chart) =>
          target.newGroup
            ? placeTaskInNewGroup(chart, taskId, {
                ...target.newGroup,
                phase: createPhase({ name: groupName(chart), color: nextPhaseColor(chart) }),
              })
            : placeTask(chart, taskId, target),
        ),
      addTask: (request) => this.#addTask(request ?? {}),
      addPhase: () => this.#addPhase(),
      deleteTask: (taskId) => this.#deleteTasks([taskId]),
      deleteTasks: (taskIds) => this.#deleteTasks(taskIds),
      deletePhase: (phaseId) => this.#deletePhase(phaseId),
      copyTasks: (taskIds) => this.#copyTasks(taskIds),
      cutTasks: (taskIds) => this.#cutTasks(taskIds),
      copySelection: () => this.#copyTasks(selectedTaskIds(state().selection)),
      cutSelection: () => this.#cutTasks(selectedTaskIds(state().selection)),
      pasteTasks: ({ afterTaskId } = {}) =>
        state().clipboard ? this.#pasteTasks(state().clipboard, afterTaskId) : false,
      pasteText: (text) => this.#pasteText(text),
      deleteSelection: () => {
        const { selection } = state();
        if (selection?.kind === 'tasks') return this.#deleteTasks(selectedTaskIds(selection));
        if (selection?.kind === 'phase') return this.#deletePhase(selection.id);
        return undefined;
      },
      undo: () => this.#restore(this.#history.undo(state().chart)),
      redo: () => this.#restore(this.#history.redo(state().chart)),
      openDocument: (key) => {
        try {
          this.#open(key);
        } catch (error) {
          this.#notices.postError('Chart not opened', error);
        }
      },
      createChart: () => this.#createLocal(this.#blankChart()),
      duplicateChart: () => this.#duplicateChart(),
      deleteLocalChart: () => this.#deleteLocalChart(),
      importFiles: (files) => this.#importFiles([...files]),
      exportChart: () => this.#exportChart(),
      exportCsv: () => this.#exportCsv(),
      printChart: () => update({ printOpen: true }),
      closePrint: () => update({ printOpen: false }),
      discardDraft: () => this.#discardDraft(),
      dismissNotice: (noticeId) => this.#notices.dismiss(noticeId),
      resolveNotice: (noticeId, actionId) => this.#notices.resolve(noticeId, actionId),
      openSettings: () => update({ settingsOpen: true }),
      closeSettings: () => update({ settingsOpen: false }),
      updateSettings: (patch) => this.#updateSettings(patch),
      setPixelsPerDay: (zoomId, pixelsPerDay) =>
        this.#updateColumnSizes(withPixelsPerDay(state().columnSizes, zoomId, pixelsPerDay)),
      setTableWidth: (tableWidth) =>
        this.#updateColumnSizes(withTableWidth(state().columnSizes, tableWidth)),
    };
  }
}
