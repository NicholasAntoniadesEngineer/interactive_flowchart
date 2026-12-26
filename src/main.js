import { PREFERENCE_DEFAULTS, Session } from './app/session.js';
import { applyColumnSizes } from './app/columnSizes.js';
import { applyMetrics, resolveMetrics } from './app/settings.js';
import { isPhoneShell } from './app/shellClass.js';
import { DraftStore } from './persistence/draftStore.js';
import { createFileSaver } from './persistence/fileTransfer.js';
import { Preferences } from './persistence/preferences.js';
import { openProjectStore } from './persistence/projectStore.js';
import { confirmChoice } from './view/dialogs.js';
import { installFileDrop } from './view/fileDrop.js';
import { createInspector } from './view/inspector/inspectorView.js';
import { installKeyboardShortcuts } from './view/keyboard.js';
import { createNoticeArea } from './view/noticeArea.js';
import { createPrintView } from './view/print/printView.js';
import { createSettingsDialog } from './view/settingsDialog.js';
import { createPaneScroll } from './view/shell/paneScroll.js';
import { createPanelToggles } from './view/shell/panelToggles.js';
import { createPhoneBar } from './view/shell/phoneBar.js';
import { createPhoneToast, withHistoryFeedback } from './view/shell/phoneToast.js';
import { createSelectionReveal } from './view/shell/selectionReveal.js';
import { applyShell, watchShellClass } from './view/shell/shellState.js';
import { requireStylesheets } from './view/shell/stylesheets.js';
import { createTouchMode } from './view/shell/touchMode.js';
import { createTaskTable } from './view/taskTable.js';
import { createTimelineView } from './view/timeline/timelineView.js';
import { createToolbar } from './view/toolbar.js';
import { installTooltips } from './view/tooltip.js';
import { buildViewModel } from './view/viewModel.js';

const STANDALONE_QUERY = '(display-mode: standalone)';

const host = (id) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element;
};

const part = (selector) => {
  const element = document.querySelector(selector);
  if (!element) throw new Error(`Missing ${selector}`);
  return element;
};

const showFatal = (error) => {
  document.body.replaceChildren(
    Object.assign(document.createElement('pre'), {
      className: 'fatal-error',
      textContent: `Planner failed to start.\n${error instanceof Error ? error.message : error}`,
    }),
  );
};

const isStandalone = () => matchMedia(STANDALONE_QUERY).matches || navigator.standalone === true;

const keepStorage = async () => window.isSecureContext && navigator.storage.persist();

const boot = async () => {
  await requireStylesheets(window);
  const storage = globalThis.localStorage;
  const root = document.documentElement;
  const projectStore = await openProjectStore({
    baseUrl: document.baseURI,
    host: window,
    fetchImpl: (url, options) => fetch(url, options),
  });
  const session = new Session({
    projectStore,
    saveFile: createFileSaver(window),
    writeClipboard: async (text) => navigator.clipboard.writeText(text),
    locale: navigator.language,
    drafts: new DraftStore(storage),
    preferences: new Preferences(storage, PREFERENCE_DEFAULTS),
    confirmChoice,
    baseUrl: document.baseURI,
    keepStorage,
    isStandalone,
  });
  applyMetrics(root, resolveMetrics(session.store.state.settings, session.store.state.shellClass, session.store.state.rowScale));

  let viewModel = null;
  let views = [];
  let queryPixels = null;
  const getViewModel = () => viewModel;
  const toast = createPhoneToast({ host: document.body, getViewModel, undo: () => actions.undo() });
  const { feedback } = toast;
  const actions = withHistoryFeedback({
    actions: session.actions,
    feedback,
    history: () => session.store.state.history,
  });

  const render = (state) => {
    if (!state.chart) return;
    viewModel = buildViewModel(state);
    applyMetrics(root, viewModel.metrics);
    applyColumnSizes(root, viewModel.columnSizes);
    applyShell(root, viewModel);
    for (const view of views) view.render(viewModel);
    if (viewModel.metrics.queryPixels !== queryPixels) {
      queryPixels = viewModel.metrics.queryPixels;
      queueMicrotask(shell.check);
    }
  };

  const touch = createTouchMode({
    root,
    actions,
    feedback,
    getViewModel,
    onChange: () => render(session.store.state),
  });
  const shell = watchShellClass({
    workspace: part('.workspace'),
    body: document.body,
    onChange: (shellClass) => {
      if (!isPhoneShell(shellClass)) touch.cancel();
      actions.setShellClass(shellClass);
    },
  });

  const board = host('board');
  const timeline = createTimelineView({
    headerHost: host('timeline-header'),
    bodyHost: host('timeline-body'),
    actions,
    touch,
    feedback,
  });
  const selectionReveal = createSelectionReveal({
    board,
    table: host('table-body'),
    canvas: host('timeline-body'),
    sheet: host('inspector'),
  });
  views = [
    createPrintView({ actions }),
    createToolbar({ host: host('toolbar'), actions, timeline, touch, getViewModel }),
    createNoticeArea({ host: host('notices'), actions }),
    createTaskTable({
      headerHost: host('table-header'),
      bodyHost: host('table-body'),
      actions,
      touch,
      feedback,
    }),
    timeline,
    createInspector({ host: host('inspector'), actions, touch }),
    createPanelToggles({ board, workspace: part('.workspace'), actions }),
    createSettingsDialog({ actions }),
    createPhoneBar({ host: host('phone-bar'), actions, touch, timeline, getViewModel }),
    toast,
    createPaneScroll({ board, timeline, onPaneShown: () => selectionReveal.revealLeading() }),
    selectionReveal,
  ];

  session.store.subscribe(render);
  installKeyboardShortcuts({ target: window, actions, getViewModel, zoomBy: (factor) => timeline.zoomBoth(factor),
    zoomRowsBy: (factor) => timeline.zoomRowsBy(factor),
  });
  installFileDrop({ target: window, actions });
  installTooltips({ root: document });
  await session.start();
  render(session.store.state);
};

boot().catch(showFatal);
