# Architecture

Static site. Native ES modules, no build step, no runtime dependencies. Target: latest Safari (macOS, iOS).

## Layers

| Layer | Path | Rule |
| --- | --- | --- |
| Domain | `src/domain/` | Pure functions over plain data. No DOM, no storage. Unit-tested with `node --test`. |
| State | `src/state/` | `Store` (immutable snapshots, `change` event) and `History` (undo/redo of chart snapshots). |
| Persistence | `src/persistence/` | Repository catalog (`projects/`), local drafts (`localStorage`), file import/export. |
| Application | `src/app/` | `Session` owns the store, implements `actions`, wires persistence and history. |
| View | `src/view/` | Render from a view model, call `actions`. Never mutate state directly. |

Data flows one way: `actions` → `Session` → `Store.update` → `buildViewModel(state)` → each view's `render(viewModel)`.

## Chart format

`projects/*.json`, format `waterfall-chart` version 6. Parsed strictly by `src/domain/chartSchema.js` (`parseChart`): every key required, unknown keys rejected, references and cycles checked. `serializeChart` writes keys in a fixed order with two-space indent so repository diffs stay minimal. `linkBends` is `{ [successorId]: { [predecessorId]: [{ x, y }, ...] } }`: the link's bend points, 1 to `ROUTE_POINTS_MAX`. `x` is calendar days after the predecessor's right edge (within ±`ROUTE_X_LIMIT`, may be negative); `y` is the share of the way from the predecessor's row (0) to the successor's row (1), and may run beyond either (within ±`ROUTE_Y_LIMIT`). The line leaves the predecessor, and for each point runs across to its `x`, then up or down to its `y`; after the last point it runs to the entry stub, to the successor's row and into the bar. A link with no entry is routed automatically. Every entry must name an existing link and no successor map may be empty. Older files load as follows: version 5 points (`x` a share of the gap) and version 3–4 single shares (`[{ x: share, y: 1 }]`) become days by multiplying `x` by the scheduled gap between the two tasks; version 2 files load with no bends; any other version is refused. Because the canonical serialization changed, a draft saved before an upgrade shows as a conflict with its repository chart once.

`projects/index.json` lists the repository projects: `{ "format": "waterfall-catalog", "version": 1, "projects": ["file.json"] }`.

Scheduling (`src/domain/schedule.js`): finish-to-start dependencies, optional start-no-earlier-than pin, durations in workdays (weekends skipped when `skipWeekends`). Day values are integers (days since 1970-01-01 UTC). A task occupies `[start, end)`; `end` is exclusive. Critical = zero slack.

## Documents and drafts

A document is a repository project or a local chart.

| Status | Meaning |
| --- | --- |
| `repository` | Showing the repository file, no local edits. |
| `draft` | Local edits saved in this browser, based on the current repository revision. |
| `conflict` | Local draft exists but the repository file changed since the draft began. |
| `local` | Chart exists only in this browser. |
| `saving` | A project store is attached and the latest edit is being written to it. |
| `saved` | A project store is attached and holds the latest edit. |

Revision = SHA-256 of the canonical serialization. Export writes the repository file name, so a draft is published by committing the exported file over `projects/<file>`.

### Project stores

`openProjectStore({ baseUrl, host, fetchImpl })` (`src/persistence/projectStore.js`) runs once at boot, before the session starts, and picks where repository projects are saved:

| Where the page runs | Store | Saves to |
| --- | --- | --- |
| Inside the claude.ai artifact viewer (`host.claude.use` exists) | `cloud` (`createCloudStore`) | The artifact database: collection `projects`, one document per file (`cloudDocumentId`: the file name without `.json`) holding `{ chart: serializeChart(chart), base, savedAt }`. `base` is the revision of the published file the edits were made on. A viewer without a database gets no store. |
| `tools/serve.py` (`npm run serve`; it answers `GET /__store__` with `STORE_PROBE`) | `files` (`createFileStore`) | `PUT projects/<file>.json` with `If-Match` set to the file's `ETag` (SHA-256 of its bytes). The server writes atomically, only for files listed in `projects/index.json`, only from this computer, and answers `409` with the file's current `ETag` when it changed on disk. |
| Any other host | none | Browser drafts, as before. |

With a store, `DocumentLibrary.attachStore(kind)` makes every repository edit write through: `save` replaces the project's chart in memory, removes any draft and returns `saving`; the session hands the chart to `ProjectSaver` (`src/app/projectSaver.js`), which runs one write at a time per file and writes only the newest chart queued behind it, then sets `saved`. A failed write keeps the newest chart as a browser draft (`keepDraft`) and posts a notice; a `ProjectConflictError` posts "File changed on disk" with Load the file (re-reads it with `loadProject`) and Keep mine (writes over it). At start a cloud copy that differs from the published file replaces it; when its `base` is not the published revision, "Published plan changed" offers Discard current changes and load published version. Browser drafts based on the current file are written to the store at start ("Browser edits saved"); older ones keep the conflict notice, whose Keep draft now saves to the store.

Before republishing the artifact, read the `projects` collection and fold any newer charts into `projects/*.json`, so the published files carry the phone edits.

The cloud store also watches the `projects` collection (`watch({ onChange, onError })`, one `onSnapshot` per page). Each page writes a random `writer` id with every save and ignores snapshots carrying its own id or pending writes. A save from another device replaces the project in the library and, when that chart is open and `saved`, the chart on screen ("Updated from another device"; undo history is cleared so undo cannot bring back the other device's overwritten state). A remote save that arrives while this page is still writing the same file is not applied, and "Edited on another device" says this page's version was kept. The file store has no watch; two pages on `tools/serve.py` are protected by the `ETag` check instead.

### Files out and in

`Session` takes `saveFile({ filename, text, mediaType })` and `locale`. `createFileSaver(window)` (`src/persistence/fileTransfer.js`) uses the `downloads` capability inside the artifact viewer, where the sandbox blocks `<a download>`, and an anchor download everywhere else. A declined save (`DECLINED_SAVE`) posts nothing; any other failure posts "<file> not exported". Export JSON (`chartFile`) and Export CSV both go through it.

Import accepts `.json` and `.csv` (file picker and drop). A CSV goes through `#importCsv`:
1. `decodeCsvBytes` handles a UTF-8, UTF-16 LE or UTF-16 BE BOM, strict UTF-8, and Windows-1252 with a warning.
2. `csvProjectId` reads the Project row's ID, and the chart with that id is the baseline. With no Project row, the open chart is the baseline.
3. `importChartCsv` builds the result, and the confirm dialog shows `importSummaryText`. The choices are Cancel, Import copy, Update, and Update and remove N when the file is from an older revision and leaves tasks out. A file with no matching chart offers Cancel and Import.
4. Update opens that chart and commits one undo step, "Import CSV", which auto-saves like any edit. Errors post one notice listing them (`importErrorText`). A file with no changes says so and commits nothing.

The CSV format itself is specified under "CSV format".

## Tasks and nesting

A task has `parentId` (format version 2). A task with children is a **summary**: its span is the min start to max end of its leaf descendants, its own `durationDays` is ignored, and it cannot be a milestone. Links on a summary apply to every leaf under it (successors of a summary wait for all its leaves; leaves inherit their ancestors' predecessors and pins). A task may not link to its own ancestor or descendant. `src/domain/hierarchy.js` (`indexTasks`, `leafDependencyGraph`) is the single home of tree logic. Edits: `addTask` (child goes after the parent's subtree), `setParent`, `indentTask`, `outdentTask`, `removeTask` (removes the subtree), `placeTask(chart, taskId, { phaseId, parentId, beforeTaskId })` (moves a task with its subtree before a new sibling, or to the end of the new sibling list when `beforeTaskId` is null; returns the same chart when no sibling list changes, whatever the stored array order; refuses a place inside its own branch, under a task it is linked to, or one that would make the links loop through the new parent), `moveTarget(chart, taskId, MOVE_UP | MOVE_DOWN)` and `moveTask(chart, taskId, step)` (one step among siblings; a top-level task at either end of its group crosses into the neighbouring group, a subtask stays under its parent). Groups: `placePhase(chart, phaseId, beforePhaseId | null)` and `movePhase(chart, phaseId, step)`. Links: `setLinkRoute(chart, predecessorId, successorId, points)` (the default route removes the entry), `resetLinkRoute` and `linkRouteOf`; `removeTask`, `removePhase` and `removeDependency` drop the bends of links they remove. Bulk edits: `src/domain/bulkEdits.js` (`updateTasks`, `removeTasks`, `shiftTasks`, `clearPins`). Setting a task's status to done sets its progress to 100%.

`schedule.tasks.get(id)` is `{ start, end, slack, critical, summary }`.

## Link routes

`src/view/timeline/dependencyRoute.js` turns a route into a path and its segments; `autoRoute(geometry)` gives the points of the automatic route (one turn after the exit stub, or the lane route when the successor starts too soon), so any link can be edited from where it is drawn. Dragging a vertical segment moves its point across, dragging a horizontal one moves it up or down, and dragging a point (shown on hover, or always for a selected task's links on a phone) moves both; the stubs at each end stay put. With Settings → Snap lines on (the default, `settings.snapLines`), a dragged line snaps to the vertical and horizontal lines of every other drawn link and to task row centres within `routeSnap` pixels. A drag commits `simplifyRoute`, which drops points that do not turn the line. Right-clicking a link, or holding it on a touch screen (`linkMenu.js`), offers Add bend point (splits the segment under the pointer without moving the line), Remove bend point (on a point), Reset route and Remove link; holding and then dragging moves the line. Double-clicking a link resets its route.

## Copy and paste

`src/domain/taskClipboard.js`. `copyTasks(chart, taskIds)` copies each chosen task with its subtasks (a subtask chosen with its parent is copied once), keeps every field, and keeps only the links and bends between copied tasks. `text` is the names, one per line, indented with a tab per level. `pasteTasks(chart, clip, { afterTaskId } | { phaseId }, newId)` inserts the copy with new ids, after that task's subtree as its siblings or at the end of the group, and returns `{ chart, rootIds }`. `tasksFromText(text)` makes a task per non-blank line, nested by leading tabs or two spaces, named by the text before the first tab.

The session keeps the copy in `clipboard` and writes `text` to the system clipboard with `writeClipboard`; a refused write posts "Copied in the planner only". ⌘C and ⌘X copy or cut the selected tasks when no text is selected and no field has focus. The `paste` event pastes after the selected task, at the end of the selected group, or at the end of the last group: text equal to the copy's `text` pastes the full copy, other text goes through `tasksFromText`. The touch task menu has Copy, Cut and Paste (after that task). Cut and paste are one undo step each.

## State shape

```
{
  chart,
  document: { key, kind: 'repository' | 'local', file: string | null, status, savedAt: string | null },
  library: [{ key, title, kind: 'repository' | 'local', hasDraft: boolean }],
  selection: { kind: 'tasks', ids: string[], anchorId } | { kind: 'phase', id } | null,
  clipboard: { tasks, linkBends, rootCount, text } | null,
  recentTaskId: string | null,
  collapsedIds: Set<string>,
  zoomId: 'day' | 'week' | 'month',
  showCritical: boolean,
  showNames: boolean,
  showGrid: boolean,
  mobilePane: 'list' | 'timeline',
  collapsedPanels: { list: boolean, editor: boolean },
  shellClass: 'phone' | 'short' | 'tablet' | 'wide' | null,
  chartDetailsOpen: boolean,
  history: { undoLabel: string | null, redoLabel: string | null },
  notices: [{ id, tone: 'error' | 'warning' | 'info', title, message, scope, actions: [{ id, label }] }],
  settings: { fontFamily, fontSize, theme, panelPosition, snapLines },
  settingsOpen: boolean,
  printOpen: boolean,
  columnSizes: { pixelsPerDay: { day?, week?, month? }, tableWidth: number | null },
}
```

`shellClass` is `null` only until `watchShellClass` first reports. User-facing text calls phases **groups** and the inspector the **task editor**. The data model keeps `phase`.

`buildViewModel(state)` (`src/view/viewModel.js`) passes the state through and adds `schedule`, `metrics` (`fontStack`, `basePixels`, `queryPixels`, `rowHeight`, `headerHeight`, `colorScheme`, `panelPosition`), `rows`, `scale`, `today`, `selectedTaskIds` (Set), `selectedTask` (exactly one selected, else null), `selectedTasks` (array when two or more), `selectedPhase`. View options pass through as they are: `zoomId`, `showCritical`, `showNames`, `showGrid`, `mobilePane`, `collapsedPanels`. `isEditorOpen(viewModel)` (`src/view/shell/shellState.js`) is true while something is selected or `chartDetailsOpen` is set.

`metrics` comes from `resolveMetrics(settings, shellClass)` (`src/app/settings.js`). In the `phone` and `short` classes it uses the phone sizes of the text-size setting (`phoneBasePixels`, `phoneRowHeight`, `phoneHeaderHeight`); with any other class, or none, it returns the desktop sizes. `queryPixels` is always the setting's own base.

| Text size | Desktop base / row / header | Phone base / row / header |
| --- | --- | --- |
| Small | 13 / 30 / 44 | 15 / 44 / 44 |
| Medium | 15 / 34 / 48 | 17 / 48 / 48 |
| Large | 17 / 40 / 54 | 19 / 56 / 52 |

`recentTaskId` is an event, not a state: a view acts when it differs from the last value it saw.

Each row is `{ kind: 'phase' | 'task', id, task?, phase, depth, hasChildren, collapsed, index, top, height }`. Phase rows and summary task rows can collapse (`collapsedIds`). The list and the timeline share these rows, so a list row and its bar always have the same `top` and `height`.

`scale.level.pixelsPerDay` already includes a custom column width; `scale.level.defaultPixelsPerDay` and `scale.level.customWidth` describe the override. `unitsFor(level, pixelsPerDay)` (`src/view/timeline/timeScale.js`) refines the header's minor unit when the columns are wide: Months show weeks from 64 px per week, Weeks show days from 24 px per day. Limits: `PIXELS_PER_DAY_MIN/MAX`, `TABLE_WIDTH_MIN/MAX` in `src/app/columnSizes.js`. `applyColumnSizes` sets `--table-width-custom` on `:root` when the table width was dragged.

Row and header sizes come from `viewModel.metrics`, never from module constants, so the font-size setting resizes the whole board.

## Actions

Implemented by `Session`, passed to every view.

| Action | Effect |
| --- | --- |
| `selectTask(taskId, { extend, range })` | Plain click selects one task. `extend` (Cmd/Ctrl) toggles it in the selection. `range` (Shift) selects visible tasks from the anchor. |
| `selectTasks(taskIds, { extend })` | Marquee result: replace, or add when `extend`. |
| `selectAllTasks()` / `selectPhase(phaseId)` / `clearSelection()` | Selection. Every selection change also closes the chart details. |
| `openChartDetails()` / `closeChartDetails()` | Show or hide the chart panel in the task editor below 72em, where the editor is otherwise hidden while nothing is selected (phone chart menu and the tablet More menu, "Chart details"). Opening clears the selection. |
| `selectRelative(offset)` | Move to the previous/next visible row. |
| `toggleCollapsed(id)` | Collapse or expand a group or summary task. |
| `setCollapsed(ids)` | Replace the collapsed set with exactly `ids`: group ids and summary-task ids (`collapsibleIds(chart)` in `src/app/collapsible.js` lists them all). Any other id throws `RangeError`. Used by More → Collapse all / Expand all and by the summary strip. |
| `setShellClass(shellClass)` | Called only by `watchShellClass` (`src/view/shell/shellState.js`). Unknown classes throw `RangeError` (`requireShellClass`, `src/app/shellClass.js`). |
| `setZoom(zoomId)` / `setShowCritical(boolean)` | View options. Persisted per browser. |
| `setShowNames(boolean)` | Shows or hides every task and group name in the timeline (toolbar and More → Names), so only the bars show; the task list keeps its names. Default `true`. Persisted per browser. Anything but a boolean throws `TypeError`. |
| `setMobilePane('list' \| 'timeline')` | Pane shown in the compact class (`src/app/mobilePane.js`). Persisted per browser. Unknown panes throw. Ignored by the layout in the other classes, where both panes show. |
| `togglePanel('list' \| 'editor')` | Collapses or restores the task list or the task editor to a thin rail (`src/app/panels.js`). Persisted per browser. Unknown panels throw. Applies in the tablet and wide classes; phones ignore it. |
| `moveTask(taskId, MOVE_UP \| MOVE_DOWN)` / `placeTask(taskId, { phaseId, parentId, beforeTaskId })` | One recorded "Move task" edit through the domain functions of the same name; afterwards any collapsed group or parent that would hide the task is opened, so a moved task never disappears. Every task move (keyboard, editor arrows, menu, list drag, timeline drag) goes through these. |
| `setPixelsPerDay(zoomId, value \| null)` / `setTableWidth(value \| null)` | Column widths (dragged, pinched or fitted). `null` resets. Persisted per browser. |
| `edit(label, transform)` | `transform(chart) → chart` from `chartEdits.js` / `bulkEdits.js`. Validated, recorded in history, saved as draft. Errors become notices. |
| `addTask()` | Toolbar Add task (tablet and wide) and the N shortcut. With a task selected: adds a **child** of it (anchor task) and keeps the parent selected, so repeated clicks add more children. With a group selected: adds at the end of that group. Otherwise: end of the last group (created if none). |
| `addTask({ phaseId })` / `addTask({ parentId })` / `addTask({ afterTaskId })`, each with an optional `select: true` | Explicit placement: end of group, child of task, sibling after the task's whole subtree. At most one placement key; an unknown id, a second key or an unknown option throws. The new task's group and collapsed ancestors open. `recentTaskId` marks the new task; with `select: true` it also becomes the only selection, otherwise the selection is unchanged. |
| `addPhase()` | Adds and selects a group. |
| `deleteTask(id)` / `deleteTasks(ids)` / `deletePhase(id)` / `deleteSelection()` | Confirm, then delete (subtrees included). |
| `undo()` / `redo()` | History. |
| `openDocument(key)` / `createChart()` / `duplicateChart()` / `deleteLocalChart()` | Library. |
| `importFiles(files)` / `exportChart()` / `discardDraft()` | Files. |
| `printChart()` / `closePrint()` | Open or close the print preview (`printOpen`). |
| `dismissNotice(id)` / `resolveNotice(id, actionId)` | Notices. |
| `openSettings()` / `closeSettings()` / `updateSettings(patch)` | Settings window. |

`Session` also takes `keepStorage()` (→ `Promise<boolean>`: `navigator.storage.persist()` in the app, `false` outside a secure context, where `navigator.storage` does not exist) and `isStandalone()` (`display-mode: standalone` or `navigator.standalone`). After the first successful save made in the `phone` or `short` class it asks for persistent storage, once per session; tablet and desktop never ask. When that is refused and the app is not on the Home Screen, it posts one info notice, "Add to Home Screen to keep charts in this browser", with an Export action, and remembers `homeScreenNoticeShown` in the preferences so the notice never repeats.

`main.js` wraps the session's actions with `withHistoryFeedback` (`src/view/shell/phoneToast.js`) before passing them to the views, so undo and redo from any route (toolbar, keyboard, toast) post "Undid …" or "Redid …" to the phone toast.

## View modules

Each view is a factory returning `{ render(viewModel) }`.

| Module | Factory | Hosts |
| --- | --- | --- |
| `src/view/toolbar.js` | `createToolbar({ host, actions, timeline, touch, getViewModel })` | `#toolbar`: the chart picker, the phone title button, status, add, zoom, critical, names, grid, history, More, and the short-landscape Today, `+` and mode bar. Menus come from `src/view/toolbarMenus.js` and `src/view/chartMenu.js` |
| `src/view/noticeArea.js` | `createNoticeArea({ host, actions })` | `#notices` |
| `src/view/taskTable.js` | `createTaskTable({ headerHost, bodyHost, actions, touch, feedback })` | `#table-header`, `#table-body`: desktop rows, phone cards or short-landscape lines |
| `src/view/rowDrag.js` | `installRowDrag({ host, board, canStart, itemAt, rowElementOf, getViewModel, onDrop })` | drag a task or group row with the mouse (desktop table only, browse mode, not while renaming, not from a task that is part of a multi-selection, matching the timeline): a 4px threshold starts it, a fixed `.row-drop-line` marks the place (red when the move is refused), the board auto-scrolls near its edges, scrolling during a drag re-targets the line, Esc cancels, the drop runs `placeTask` (then selects the task) or `placePhase` (then selects the group) |
| `src/view/rowDrop.js` | `dropPlacementAt({ chart, rows, y, taskId })` → `{ target, top, depth, state }` or null | upper half of a task row: before it; lower half: first subtask of an open parent, else after it; upper half of a group row: end of the group above; lower half: start of the group. Null over the dragged branch or where nothing would move. `phaseDropAt({ chart, rows, y, phaseId })`: the upper half of a group's block places the dragged group before it, the lower half after it; null where nothing would move. |
| `src/view/timeline/timelineView.js` | `createTimelineView({ headerHost, bodyHost, actions, touch, feedback })` → also `scrollToDay(day)`, `fitToWidth()`, `zoomTo(zoomId)` | `#timeline-header`, `#timeline-body` |
| `src/view/inspector/inspectorView.js` | `createInspector({ host, actions, touch })` | `#inspector`: the docked editor, or the phone layout (sheet in the compact class, docked column in short landscape) |
| `src/view/shell/phoneBar.js` | `createPhoneBar({ host, actions, touch, timeline, getViewModel })`; also exports `createTodayButton`, `createAddButton`, `createModeBar`, `selectionPrompt`, reused by the short top bar | `#phone-bar` |
| `src/view/shell/phoneToast.js` | `createPhoneToast({ host, getViewModel, undo })` → `{ feedback, render }`; `withHistoryFeedback({ actions, feedback, history })`, `historyMessage`, `toastAction`, `TOAST_MS` | one `.phone-toast` pill in `body` |
| `src/view/shell/touchMode.js` | `createTouchMode({ root, actions, feedback, getViewModel, onChange })` → `touch` | `:root[data-touch-mode]` |
| `src/view/print/printView.js` | `createPrintView({ actions })` | own `<dialog>` preview plus a print-only document |
| `src/view/dialogs.js` | `confirmChoice({ title, message, choices })` → `Promise<id \| null>`; `focusOpened`, `createFocusReturn`, `backdropCloser` | own `<dialog>` |
| `src/view/fileDrop.js` | `installFileDrop({ target, actions })` | window |
| `src/view/settingsDialog.js` | `createSettingsDialog({ actions })` | own `<dialog>` |
| `src/view/tooltip.js` | `installTooltips({ root })` | one shared popover |
| `src/view/shell/paneSwitch.js` | `createPaneSwitch({ actions })` → `{ element, render }` | the List / Timeline segments, mounted by the phone bar |
| `src/view/shell/paneScroll.js` | `createPaneScroll({ board, timeline, onPaneShown })` | opening position and remembered horizontal position of the timeline (see Timeline) |
| `src/view/shell/selectionReveal.js` | `createSelectionReveal({ board, table, canvas, sheet })` → also `revealLeading()`; pure `rowScrollTop`, `barInView`, `scrollWithin` | scrolls the selected row (and its bar, when less than a touch target of it shows) clear of the task editor, again when the sheet or the phone board resizes; with less than a row of board left above the sheet it shows the row's top; `revealLeading()` also places the bar in the leading half of the timeline, so its label shows |
| `src/view/shell/shellState.js` | `applyShell(root, viewModel)`, `namesFlag(showNames)` and `gridFlag(showGrid)` (`'shown'` or `'hidden'`; anything but a boolean throws `TypeError`), `isEditorOpen(viewModel)`, `readShellClass(workspace)`, `watchShellClass({ workspace, body, onChange })` → `{ check }` | `data-mobile-pane`, `data-names`, `data-grid`, `data-editor-open`, `data-shell-class`, `data-list-collapsed`, `data-editor-collapsed` on `:root` |
| `src/view/shell/panelToggles.js` | `createPanelToggles({ board, workspace, actions })` → `{ render }` | the arrow buttons in the top corner of the task list and the task editor (`styles/panels.css`); tablet and wide only |

Shared view helpers:

| Module | Exports |
| --- | --- |
| `src/view/icons.js` | `icon(name)`, `iconPaths(name)` → `{ paths, filled }`, `hasIcon(name)` (own names only), `statusIconName(status)` (one glyph per status; throws for an unknown status). Glyphs are 16 × 16 strokes in `currentColor`; filled shapes use `evenodd`. |
| `src/view/format.js` | Date formatters take inclusive day numbers: `formatDayMonth` ("9 Dec"), `formatWeekdayDate` ("Mon 11 Jan"), `formatDateRange(first, last, formatDay?)` with `RANGE_SEPARATOR`, `finishDayOf(calendar, span)` (last workday of a span), `formatSpanDates(calendar, span, formatDay?)`, `formatWorkdays` ("4 days"), `formatShortDays` ("10d"), `formatDayShift` ("+2d", "−3d", with `MINUS_SIGN`), `formatSavedTime(iso, now?)` ("17:32" today, else "12 Nov, 17:32"), `formatCount`, `joinSummary` with `SUMMARY_SEPARATOR` (" · "), `STATUS_LABELS`, `DOCUMENT_STATUS_LABELS`. |
| `src/view/longPress.js` | `LONG_PRESS_MS` (450), `installLongPress({ host, selector, enabled, onHold })` → uninstall; pure `isHoldPointer`, `beyondSlop`, `createHoldTracker`. |
| `src/view/contextMenu.js` | `openContextMenu({ anchor, x?, y?, groups })`; pure `checkMenuGroups`, `anchorBox`, `menuSide`. |
| `src/view/taskMenu.js` | `taskMenuGroups(viewModel, taskId, { actions, touch, report })` (the one task menu of the list and the timeline), `statusToggle(task)`, `linkTargetIds(chart, taskId)`, `createChangeReporter({ getViewModel, feedback })`. |
| `src/view/pressGuard.js` | `installPressGuard(host)`, pure `isStrayClick`: stops a mouse or click event on a button the pointer never pressed, such as the click that follows a tap after the layout moved under the finger. Used by the task list and both timeline hosts. |
| `src/view/chartMenu.js` | `createChartMenu({ id, open, sections })` → `{ element, show(viewModel), clear() }`; pure `chartStatusText(document, now?)`, `libraryGroups(library)`. |
| `src/view/toolbarMenus.js` | `createMenuItems({ actions, timeline, touch, getViewModel, closeMenus })` → `{ fileInput, toggleCritical, toggleNames, toggleGrid, deskMore(), phoneMore(), chartSections(), render }`; `zoomTip`, `historyTip`, `redoLabel`, `setEnabled`, `whenEnabled`. |
| `src/view/tableHeader.js` | `createTableHeader({ host, actions, touch })`: the desktop column header, the summary strip (cards) or a "Task" heading (lines). |
| `src/view/listRowModel.js` | `listLayoutOf(shellClass)` (`'card'` for phone, `'line'` for short, else `null`), `pickStateOf(row, mode, isLinkTarget)`, `taskMeta`, `progressShare`, `createListDescriber(viewModel, layout)`, `PICK_STATES`. |
| `src/view/listRows.js` | `buildListRow(row, details, handlers)`: one card or line row. |
| `src/view/listSections.js` | `sectionRows(rows)`, `createListSections(host)`: wraps each group's card rows in a `.list-section` (`role="rowgroup"`). |
| `src/view/listSummary.js` | `summarizeChart(viewModel)`, `isLate`, `buildSummaryStrip(summary, { active, reveal })`. `collapsedAfterReveal(chart, collapsedIds, taskId)` lives in `src/app/collapsible.js`, shared with the session's task moves. |
| `src/view/shell/phonePlacement.js` | `phonePlacement(viewModel)`: where the phone `+` adds, always with `select: true`. |
| `src/view/shell/stylesheets.js` | `requireStylesheets(window)`, `missingStylesheets(links)`: `main.js` awaits it before anything reads CSS, because WebKit can run the module script while a stylesheet is still loading; a stylesheet that never loads fails the boot. |
| `src/view/shell/boardFlags.js` | `boardFlag(element, property)` reads a CSS-published flag; `isDisplayed(element)`. |
| `src/view/timeline/edgeLabels.js` | `createEdgeLabels()` → `{ render, place }`; pure `edgeLabelLayout`, `labelOffset`, `labelLeadEnd`, `isPinnedPlacement`, `READABLE_TARGETS`. |
| `src/view/timeline/zoomChip.js` | `renderZoomChip({ zoomId, zoomTo, fit })`, `zoomMenuGroups`. |
| `src/view/timeline/zoomMath.js` | `nearestZoomId(pixelsPerDay)`, `fitZoom`, `pinchZoom`, `fitScrollLeft`, `FIT_SPAN_SHARE` (0.75), `FIT_LEAD_SHARE` (0.1). |
| `src/view/timeline/scrollAnchor.js` | `openingDay({ today, schedule })`, `leadScrollLeft({ x, visibleWidth, share? })`, `dayAtShare`, `TODAY_LEAD_SHARE` (0.25). |
| `src/view/timeline/pinchZoom.js` | `installPinch({ hosts, enabled, onStart, onChange, onEnd })`. |
| `src/view/timeline/dragFeedback.js` | `moveMessage`, `resizeMessage`: the toast text after a drag. |
| `src/view/timeline/dragMath.js` | Drag threshold and day math; `edgeScrollStep` with `EDGE_SCROLL_ZONE_PX` (32) and `EDGE_SCROLL_STEP_PX` (12). |
| `src/view/inspector/phoneFrame.js` | `phoneRoot(panel, context, options)`, `peekRow`, `rangeFact`, `detailFact`, `criticalMark`. |
| `src/view/inspector/keyboardLift.js` | `createKeyboardLift({ host, isActive, onChange })`, pure `keyboardOverlap`. |
| `src/view/inspector/taskQuick.js` | `quickRow` (status and duration stepper), `progressRow`, `datesSection`. |
| `src/view/inspector/taskArrange.js` | `arrangeSection`. |
| `src/view/inspector/sheetDetents.js` | `TAP_SLOP_PX` (6), `toggledDetent`, `dragHeight`, `releaseTarget`, `createVelocityTracker`. |

`touch` (from `createTouchMode`) is `{ mode(), pick(taskId), startSelect(taskId?), startLink(taskId), cancel(), isLinkTarget(taskId), menu({ taskId, anchor, x, y }) }`. It is view state, not store state. Every task-row, bar and bar-label tap offers `pick` first.

`feedback` (from `createPhoneToast`) is `{ changed(message, action?) }`. Callers post only when the chart changed (`createChangeReporter` compares the chart before and after).

## Tooltips

Every control and every meaningful glyph carries `data-tip="<what it does>"`: one short sentence, plain words, with the keyboard shortcut in parentheses where one exists, e.g. `data-tip="Highlight the tasks that set the finish date"`. `installTooltips` shows it on hover (delay) and on keyboard focus. Icon-only buttons keep `aria-label` as well. After a touch press no hover tip shows until a mouse or pen moves away from the touch point (`src/view/tipIntent.js`), so mouse events replayed after a tap never open one. Context-menu items, toast actions and zoom-chip items require a tip (`checkMenuGroups`, `toastAction` throw without one).

Keyboard (`src/view/keyboard.js`; the keys shown in tips come from `SHORTCUT_KEYS` in `src/view/shortcuts.js`): ↑/↓ select the previous/next row, ⌘↑/⌘↓ move the selected task one step (`actions.moveTask`, crossing into the neighbouring group at either end; the table keeps the moved row in view) or the selected group (`movePhase`); with several tasks selected, or when nothing can move, the key is consumed and nothing happens, Tab/⇧Tab indent/outdent in the table, Return renames, N adds a task, ⌫ deletes the selection, Esc clears it, ⌘A selects all tasks, ⌘Z/⇧⌘Z undo and redo. Shortcuts are ignored while a text field, select, dialog or popover has focus.

Timeline mouse and tablet gestures (`src/view/timeline/dragController.js`, modes in `gestureModes.js`; not in the phone classes): the drag direction is fixed when it passes the 4px threshold (`isVerticalDrag`: vertical travel more than 1.5 × horizontal). A sideways drag on a bar moves its dates (all selected bars together); a vertical drag on a bar that is not part of a multi-selection reorders it (`reorder`: the bar follows the pointer, a `.timeline-drop-line` and a readout name the destination, the drop runs `placeTask`). A vertical drag that starts on a group's header band moves the group (`regroup`, `placePhase`); any other drag on empty space draws the marquee. Dragging a link whose route has room (`canBend`) moves the segment or point under the pointer (`bend`, saved by `setLinkRoute`; see "Link routes"); a click still selects the successor, a double-click resets the route and a right-click opens the link menu. Reorder and regroup drags auto-scroll the board near its top and bottom edges (`verticalScrollStep`). Esc cancels any drag.

## Page layout

```
html                                block-size 100dvh, safe-area insets as padding-block
  body                              grid rows: auto auto minmax(0, 1fr) auto
    header#toolbar.toolbar          desktop toolbar, or the phone top bar
    div#notices.notices
    main.workspace                  row 3 in every class
      section#board.board            single scroll container (both axes)
        div#table-header.board-corner   sticky top + left
        div#timeline-header.board-scale sticky top
        div#table-body.board-rows       sticky left
        div#timeline-body.board-canvas
      aside#inspector.inspector
    nav#phone-bar.phone-bar          row 4, compact class only
    div.phone-toast                  fixed
    div.context-menu-point + div.context-menu   fixed, shared by every context menu
```

The top and bottom safe-area insets are applied once, as padding on `html`; bars add only the inline insets. Fixed layers (toast, notices on phones, dialogs, menus) use `env()` directly.

### Size classes

`styles/layout.css` places the board and the task editor by the `app` container width (body) and the viewport height.

| Class | Condition | Board | Task editor |
| --- | --- | --- | --- |
| Compact (`phone`) | width < 40em, height >= 30em | One pane, chosen by `:root[data-mobile-pane]`; no table splitter | Bottom sheet over the board, above the phone bar, shown while the editor is open |
| Short landscape (`short`) | width < 72em, height < 30em | Both panes, a name-only column of 14em; while the editor is open the name column hides and the timeline keeps the rest | Docked right column, `min(--inspector-width, 45%)`, shown while the editor is open |
| Tablet portrait (`tablet`) | 40em <= width < 72em, height >= 30em | Both panes | Docked below the board, sized to content up to 45dvh, shown while the editor is open |
| Wide (`wide`) | width >= 72em | Both panes | Docked right (or below, from the panel position setting), always shown |

`layout.css` publishes the class as `--shell-class` on `.workspace`, from the same container and media queries; it is the only place the breakpoints decide the class. `watchShellClass` reads it once synchronously at boot, before the first render, and again from a `ResizeObserver` on `body` (inside the callback and once more on the next frame, because WebKit can still report the old height query inside the callback when a rotation crosses `height < 30em`); `main.js` also calls `check()` after the text size changes. The class is stored with `setShellClass`; leaving the phone classes cancels any touch mode. JS never repeats a breakpoint number: phone-only behaviour checks `isPhoneShell(viewModel.shellClass)` (`phone` or `short`), and CSS checks `:root[data-shell-class]` or repeats the class's own container and media query.

The `em` of the size classes is the text-size setting's own base: `applyMetrics` publishes `--font-query` (`queryPixels`) next to the phone-aware `--font-base`, `body` uses `--font-query`, and `body > *` resets to `--text-m`, so the phone sizes never move the thresholds.

`applyShell` (`src/view/shell/shellState.js`) sets `data-mobile-pane`, `data-names` (`namesFlag`), `data-grid` (`gridFlag`; `'hidden'` removes the row dividers and the date gridlines from the timeline, keeping the group bands and the today line), `data-editor-open`, `data-shell-class`, `data-list-collapsed` and `data-editor-collapsed` on `:root` on every render; `createTouchMode` sets `data-touch-mode`. The inspector publishes its visible sheet height as `--sheet-block-size` on `:root` (0 when it is not a sheet); in the compact class the board uses it as `padding-block-end` and `scroll-padding-block-end`, so the selected row can always scroll above the sheet. The board declares `--board-reveal: selection` in every class but wide, which turns on `createSelectionReveal`, and `--board-panes: single` in the compact class. The editor ignores pointer input for `--layout-arm-delay` after it appears, so the tap that opened it cannot land on a control (`ghostClickGuard.js` also drops mouse events on it from a press that began outside).

`:root[data-names='hidden']` (Names off) sets `display: none` on the bar labels (`.timeline-bar-label`), the phone edge labels (`.timeline-labels`) and the group pills (`.timeline-groups`) inside `.timeline-body`, in every class, so hidden names take no room, taps or focus. Bars, links, the today line, the date header, the task list and the print view are unchanged; a bar keeps its name in `aria-label` and `data-tip`.

`applyMetrics` sets `--font-ui`, `--font-base`, `--font-query`, `--row-height`, `--header-height` and `color-scheme` on `:root` on every render, so table and timeline rows align and every size follows the settings. All type sizes are `--text-*` tokens derived from `--font-base`; control heights are `--control-height` / `--control-height-compact`; touch targets are `--control-touch-size` (44px, `forms.css`). No component sets its own font family or pixel font size; SVG text uses the same tokens through CSS classes.

Surfaces come from the three tiers in `styles/tokens.css` (`--surface-chart` / `--surface-chart-band` for the timeline, `--surface-list` / `--surface-task` / `--surface-group` for the list, `--surface-editor` / `--surface-toolbar` for the chrome and the editor), applied by `styles/surfaces.css`. `html` takes `--surface-toolbar` in every class, so the safe-area padding matches the chrome; in the phone classes `body` does too, so Safari tints its bars like the app chrome. In the phone classes the toolbar menus take `--surface-toolbar` and their segmented controls `--surface-segment`. There is no weekend shading. A group's summary bracket on the timeline shows only while the group is collapsed.

## Phone design

This section applies only to the `phone` and `short` classes; tablet and wide keep the desktop layout. CSS gates it inside `@container app (width < 40em)` with `@media (height >= 30em)` (compact), `@container app (width < 72em)` with `@media (height < 30em)` (short), or `:root[data-shell-class]`; JS gates it with `isPhoneShell`. In the phone classes every `input` (except checkbox, radio, range, colour and file), `select` and `textarea` renders at `max(var(--text-m), var(--input-min-font))` (16px), so focusing a field never zooms the page.

### Chrome

| Part | Compact portrait | Short landscape |
| --- | --- | --- |
| Top bar (`--phone-topbar-block`, 44px) | Chart title button `.toolbar-title` (title and disclosure; opens the chart menu), status dot, Undo, More | Same, plus Today and `+` before Undo |
| Chart menu (`popover="auto"`, anchored to the title) | Status line (dot and "Draft · saved 17:32", from `chartStatusText`); the charts under "Repository" and "This browser" (check on the current one, "Draft" tag on a repository chart with a draft; picking one opens it); Chart details (toggles `chartDetailsOpen`); New chart, Duplicate, Import, Export, Print, Discard draft (draft or conflict only); Delete chart (red, last, local charts only) | Same, in two columns |
| More menu (`phoneMore`) | Days / Weeks / Months (`timeline.zoomTo`; picking one closes the menu), Fit (`timeline.fitToWidth`), Critical path, Names, Grid, Collapse all, Expand all; Redo (with its label, "Redo move task"), Select tasks, Add group; Settings | Same, in two columns (`.menu-section--column` starts the second) |
| Phone bar (`--phone-bar-block`, 48px) | List / Timeline segments (filling the space), Today (timeline pane only; its label hides when the bar is under 20em), tinted round `+`. Stays visible under the sheet | Not shown |
| Select mode bar | Done (clears the selection), "3 selected" (or "Tap tasks to select"), Edit (leaves select mode, keeps the selection, so the selection editor opens), Delete (confirms, then leaves select mode); Edit and Delete are disabled while nothing is selected | Replaces the top bar |
| Link mode bar | Link icon, "Tap the task that must finish first", Cancel | Replaces the top bar |

The picker `<select>`, the tablet/desktop Add task button, Redo, the zoom segments, the critical button, the Names button and the Grid button are hidden in the phone classes. The tablet and wide toolbar and their More menu (`deskMore`) are unchanged, except that the tablet More menu also offers Chart details (hidden in the wide class, where the editor already shows the chart while nothing is selected); there the zoom row, Critical path, Names and Grid move into More (the `menu-view` section) only when the toolbar is under 52em, and under 64em Critical path, Names and Grid show their icon only.

The phone `+` (bottom bar and short top bar) adds through `phonePlacement`: after the last selected task in row order (as a sibling after its subtree), at the end of the selected group, else at the end of the last group, always with `select: true`. Tablet and desktop Add keep the child rule. Segmented options in the phone bar and the menus extend their hit area to `--control-touch-size`.

### Feedback toast

`createPhoneToast` mounts one `.phone-toast` pill with a `role="status"` message and one action button. `feedback.changed(message, action?)` shows it for `TOAST_MS` (5000); the next call replaces it; the default action is Undo (`actions.undo()`), and every action needs a tip. It does nothing in the tablet and wide classes and hides on a chart switch or when the class leaves the phone classes.

| Source | Message |
| --- | --- |
| Status circle or menu Mark done / Mark in progress | "Marked Buy domain name done" |
| Bar drag | "Moved Buy domain name +2d", "Moved 3 tasks −1d" |
| Menu Move up / Move down | "Moved Buy domain name up", "Moved Buy domain name down" |
| Bar resize | "Buy domain name now 4 days" |
| Link pick | "Host app waits for Buy domain name" |
| Menu Delete (after the confirm) | "Deleted Buy domain name" |
| Undo / Redo from any route | "Undid move task" with Redo, "Redid move task" with Undo |

Edits typed in the editor post no toast; the top-bar Undo covers them. In the compact class the toast sits above the phone bar plus the sheet, or above the phone bar alone while the sheet is at its full detent, so it never covers the top bar. In short landscape it sits at the bottom, clear of the docked editor.

### Touch modes

`createTouchMode` keeps one mode: `browse`, `select` or `link { taskId }`, published as `:root[data-touch-mode]`. Escape leaves select mode (clearing the selection, like Done) and link mode.

- **Select** (More → Select tasks, or the task menu's Select). `startSelect()` keeps an existing task selection, `startSelect(taskId)` starts from that task. A row or bar tap toggles the task (`selectTask(id, { extend: true })`). The task editor is hidden and the detent resets.
- **Link** (the task menu's Waits for…, or Pick on chart in the editor's Links). The editor is hidden but keeps its detent. Valid predecessors (`linkTargetIds`, from `canDependOn`) look normal. In the list the source row is highlighted and inert; every other row, bar and bar label that is not a valid predecessor is dimmed and ignores taps. Tapping a valid task adds the link (`edit('Add link', addDependency(...))`), posts the toast and returns to browse, so the editor comes back on the same task at the same detent.
- Group rows and group pills do nothing outside browse mode; the summary strip chips are disabled.

### Context menu and long press

`openContextMenu({ anchor, x?, y?, groups })` opens one shared `popover="manual"` `.context-menu` (`role="menu"`, a hold's finger lift never light-dismisses it). `groups` is 1–3 arrays of `{ id, label, tip, run, icon?, tone?: 'danger', checked? }`, hairlines between groups, danger items last; `checkMenuGroups` throws on anything else. CSS anchor positioning places it from a fixed `.context-menu-point` (a 1px point at the touch, spanning the anchor's height): below, else above, else beside the anchor (`menuSide`); when none fits but the screen height does, it centres over the anchor. Arrow keys, Tab, Home and End move focus. It closes on an outside press (which is swallowed with its follow-up mouse events), Esc (focus returns), a scroll that moves the anchor, a width change or window blur. The anchor gets `.context-menu-source`: a list card lifts as a card, a bar lifts like a held bar.

The task menu (`taskMenuGroups`, shared by the list and the timeline; `touch.menu` opens it only in browse mode):

| Group | Items |
| --- | --- |
| Structure | Add task below (`addTask({ afterTaskId, select: true })`), Add subtask (`addTask({ parentId, select: true })`), Waits for… (only when some task can be a predecessor), Move up and Move down (each only when `moveTarget` allows it) |
| State | Mark done / Mark in progress (leaf tasks only), Select |
| Removal | Delete (red; confirm; toast) |

`installLongPress` is the list's hold: touch and pen only, primary pointer; `LONG_PRESS_MS` (450); cancelled by movement past `TAP_SLOP_PX` (6), a second pointer, a cancel, a key press or window blur. While pending, the row tints and shrinks; after a hold the release and the click that follows are swallowed and scrolling stops. The host gets `.long-press` (`user-select: none`, `-webkit-touch-callout: none`; fields keep text selection) and `--long-press-duration`. It never relies on the `contextmenu` event, which it cancels on the host.

Long-press rules:

| Where | Hold | Release without moving | Move after the hold |
| --- | --- | --- | --- |
| Task row (phone and short, browse) | Opens the task menu at the touch point | Menu stays open | n/a |
| Group row | No menu; a tap selects the group | | |
| Unselected bar (phone classes, touch) | Selects it (browse) | Opens the task menu | Pans; nothing moves |
| Selected bar (phone classes, touch) | Lifts it (`--lift-scale` 1.04, shadow) | Opens the task menu, after scrolling the bar clear of the sheet | Drags it (and the other selected bars) |
| Resize handle of the selected bar | No hold: drags at once | | |

Before the hold, moving past `TAP_SLOP_PX` cancels it and the board pans. A second touch cancels a pending hold or drag. On a touch in the tablet and wide classes the earlier rule stays: the selected bar drags at once, other bars and the marquee after a hold.

### List

The task list renders by `listLayoutOf(shellClass)`: desktop table rows (`tableRows.js`) in tablet and wide, **cards** in the compact class, **lines** in short landscape. Both list layouts drop the Owner, Start and Days cells, the in-row action buttons and double-tap inline rename (Enter on a focused row still renames; a mouse double-click on the name does too). Every row is the phone row height.

- **Task card.** A leading status button (`--list-lead`, a touch target) with one glyph and colour per status; the title line (milestone glyph, name with ellipsis); the meta line in secondary text: pin glyph when pinned, the date range (a single date for milestones), `Nd` (or "3 subtasks" for a summary), the owner, and the critical marker (icon and the word "Critical" in `--critical`) while Critical path is on. A `--list-stripe` (3px) leading edge and a `--list-progress` (2px) bottom hairline at the progress share, both in the group colour. Depth indents by `--list-indent-step`. A summary card leads with its collapse chevron instead of the status button.
- **Status tap** (leaf tasks): any status but Done → Done (the domain sets progress to 100%); Done → In progress. Toast with Undo.
- **Group row.** Chevron, swatch, name, task count and, on cards, the group's date range. On cards it is sticky under the summary strip (`inset-block-start: var(--header-height)`), and each group's rows sit in a `.list-section` so the next group pushes it up. The list pane's scroll padding keeps a revealed row below the sticky group row.
- **Line row** (short landscape). Status button or chevron and the name on one line; the header shows "Task".
- **Modes.** In select mode a check circle replaces the status button; in link mode the status is a plain glyph and rows take `data-pick` (`source`, `target`, `blocked`).
- **Summary strip** (`#table-header` on cards; `summarizeChart`). One line: "Finishes Fri 8 Jan" (the project's last workday), a "2 late" chip when any leaf task is late, and a "Next: Web app live · 9 Dec" chip for the earliest milestone that is not done and starts today or later. Late = not done and either finishing before today, or not started and starting before today. A chip tap expands the task's collapsed group and ancestors (`collapsedAfterReveal`, `setCollapsed`) and selects it. The milestone name ellipsizes first; under a 24em strip the finish date shortens to "8 Jan" and "Next:" becomes the milestone glyph. Chips have a `--control-touch-size` hit box.

### Timeline

In the phone classes the hosts get `.timeline-body--compact` and `.timeline-header--compact`, and the canvas, bars and date header take `touch-action: pan-x pan-y`. The timeline pane shows no name column; group pills pin to the leading gutter (also in short landscape while the name column is hidden) and select the group on a tap in browse mode. With Names off (More → Names) neither the group pills nor the bar labels show. With Grid off (More → Grid) the row dividers and the date gridlines go; the group bands and the today line stay. The gridlines are drawn faint on purpose (`--timeline-grid-line`, `--timeline-grid-line-major` in `styles/timeline.css`) and the group bands are mixed toward the chart surface (`--timeline-band-strength`), so the bars and the links carry the eye.

- **Bars.** No SVG label, no link dot, no marquee and no double-click to add. Each bar gets an invisible hit rectangle as tall as the row and at least a touch target wide (`hitBox`). Only the selected bar shows a resize handle: a touch target wide, row tall, centred on the bar's end and drawn as a grip (`compactHandleBox`, `gripBox`); milestones and summaries have none. Dependency arrows are not tappable.
- **Dependencies** (`linkLayers`). Nothing selected and Critical path off: no arrows. Links touching a selected task draw above the bars; with Critical path on, links between two critical tasks draw under them. Tablet and wide draw every link.
- **Bar labels** (`edgeLabels.js`). One HTML button per task row over the canvas, sticky inside the gutter (`--timeline-edge-lead` + `--timeline-edge-gutter`), placed by `edgeLabelLayout` on every animation frame of a scroll and on resize, measuring only the rows in view. A label trails its bar when the whole name fits on screen. A bar whose end is off the start edge pins its label there (`start-edge`, chevron `‹`); a bar wholly past the end edge pins it there (`end-edge`, chevron `›`). Otherwise the label sits just before the bar (`lead`, ending `dependencyStub` before it, chevron toward the bar) when it fits there. Failing all of those, the side with more room shows the name cut with an ellipsis when that room is at least `READABLE_TARGETS` (2) touch targets; else the label becomes an `end-edge` chip, or hides for the task open in the editor. Pinned and lead labels draw as chips. A tap selects the task; a tap on a pinned chip also scrolls its bar in. Labels are at least a touch target wide.
- **Drag.** Day snapped with the live readout, as on desktop. While moving or resizing, a finger within `EDGE_SCROLL_ZONE_PX` (32) of the visible edge it travels toward scrolls the board by `EDGE_SCROLL_STEP_PX` (12) per frame. A committed change posts the toast. Tapping empty canvas clears the selection.
- **Opening position** (`paneScroll.js`, `openingDay`). On opening a chart, and on first showing the timeline pane for that chart, today is placed a quarter of the way in (`TODAY_LEAD_SHARE`) when it falls inside the project span; otherwise the project start is. After that the compact class restores the timeline's own horizontal position on every switch back. When a task is selected as the timeline pane is shown, `revealLeading()` runs after and brings its bar into the leading half. In tablet and wide a chart switch scrolls to the project start, as before.
- **Today.** The phone bar's Today (timeline pane only) and the short top bar's Today call `timeline.scrollToDay(viewModel.today)`, which in the phone classes centres the day `TODAY_LEAD_SHARE` of the way in.
- **Zoom chip** (`zoomChip.js`). A sticky button at the trailing end of the date header showing the scale ("Weeks ⌄"); its pill sits in the upper (month) tier so the date tier stays readable, and its hit area is the full header height. It opens a context menu: Days, Weeks, Months (current one checked) and Fit. The phone header has no column-resize handles.
- **Presets and Fit.** `zoomTo(zoomId)` keeps the day at the centre of the timeline; in the phone classes it also clears that level's custom width, so a preset always means the same scale. `fitToWidth()` sizes the project span to `FIT_SPAN_SHARE` (0.75) of the visible width inside the gutters, clamped to `PIXELS_PER_DAY_MIN/MAX`, switches to the nearest level, stores the width, and leaves `FIT_LEAD_SHARE` (0.1) of the width before the project start.
- **Pinch** (`pinchZoom.js`, phone classes only). WebKit `gesturestart` on the header or canvas host (default prevented, so Safari never zooms the page) cancels any hold or drag; the change and end listeners go on the node the gesture started on, because the live preview redraws the SVG under the fingers and a detached node's events never bubble to the hosts. Each frame previews the scale through the column-resize preview path, anchored at the pinch midpoint, with no store or preference writes. On `gestureend` it commits once: `setZoom` to the level whose default pixels per day is nearest on a log scale (`nearestZoomId`) and `setPixelsPerDay` for that level.
- **Date header** (`headerModel.js`, every class). The lower-row labels thin by one even stride (`LABEL_STRIDES`), picked from the narrowest whole unit; a part-unit cell at either end of the scale shows its label only when the label fits in it.
- **Redraw.** `timelineView` keeps the board's scroll position on both axes across its redraw: WebKit resets it when the canvas, the labels and the group pills are replaced together and no other pane gives the board its height.

### Task editor

`createInspector` builds the phone layout (`phoneRoot`, `data-layout="phone"`) whenever `isPhoneShell` holds: a peek block (`.inspector-peek`) followed by the sections (`.inspector-body`), with no footer. In the compact class it is a non-modal bottom sheet (`--inspector-mode: sheet`); in short landscape the same layout is the docked right column, scrolling as one stack under a sticky header row. Tablet and wide keep the docked layout (`dockRoot`) with its header, sections and footer. Edits apply live through `context.edit`; there is no Done or Cancel.

Peek block, top to bottom:

1. **Header row.** Group swatch; the facts in secondary text ("Mon 23 Nov – Fri 4 Dec" or, under 11.5em, "23 Nov – 4 Dec"; then "10 days · Critical" or "10 days · 2 days slack"); `‹` `›` (`selectRelative(-1 | 1)`, disabled at either end; tasks and groups only); `×`. In the compact class the grabber spans the whole row behind its buttons, with the bar drawn at its top.
2. **Name** (one line).
3. **Quick row.** Status select with its dot and the duration stepper (`−` field `+`, `durationSteps` / `steppedDuration`; hidden for milestones and summaries).
4. **Progress** slider (leaf tasks only).

Sections below the peek, as plain stacked headings: **Dates** (Start with its pin chip and source hint, Finish read-only, Milestone; a summary shows its own dates), **Links** (chips with ×, Add link, **Pick on chart** → `touch.startLink(task.id)`), **Subtasks** (summaries only), **Details** (Group, Owner, Cost, Notes), **Arrange** (Inside; Indent, Outdent, Move up, Move down as icon buttons; Add subtask with `select: true`; Delete).

| Record | Peek | Sections |
| --- | --- | --- |
| Group | Facts (range, task count), name, Colour | Arrange: Move up, Move down, Add task (`select: true`), Delete |
| Selection | Facts (range, workdays), "3 tasks", shared Status, Shift (a number of days, Earlier, Later; `shiftTasks`) | Dates (pins, Clear pins), Details (Group, Owner), Tasks, Delete 3 tasks |
| Chart (Chart details) | Facts (range, workdays, task count), chart title, Start | Schedule (Skip weekends), Summary, Document |

Sheet (compact class only, `inspectorSheet.js`):

- **Detents.** Peek = `min(measured peek block, --sheet-peek-max (50dvh), room)`; full = `max(peek, room − --inspector-sheet-top-gap)`, where room is the board's height less the keyboard lift. The sheet sits at the bottom of the workspace, so at full it stops just below the top bar and above the phone bar, and the top-bar Undo stays reachable.
- **Grabber.** A tap toggles peek and full; a drag follows the finger and settles on the detent nearer to the height projected from the release velocity; a projected height below three quarters of the peek closes the editor; ArrowUp and ArrowDown pick a detent.
- **Detent memory.** Retargeting (‹ ›, a row or a bar) keeps the detent; it resets to peek when the editor closes, in select mode, and for a new task.
- **Close.** × or a swipe down clears the selection, or closes the chart details; Esc clears the selection.
- **Keyboard.** While a text field in the sheet has focus, `createKeyboardLift` measures how far the keyboard (`visualViewport`, on resize and scroll) covers the sheet and lifts it by that much (`--inspector-keyboard-lift`). On coarse pointers, at the peek detent, a focused field in the peek hides the other peek rows (`.inspector-peek-extra`), leaving the header and the name. Both undo when the field loses focus.

New tasks: when `recentTaskId` is the only selected task in a phone class, the editor resets to peek and focuses and selects the name in the same render as the add, inside the user's tap, so iOS raises the keyboard. That task's name field takes `enterkeyhint="next"`: Return commits the name and adds the next sibling (`addTask({ afterTaskId, select: true })`), which gets the focus in turn, so tasks chain without leaving the keyboard. A name error stops the chain.

### Notices and dialogs

In the phone classes `#notices` floats over the board just under the top bar, so a notice never moves the rows; info notices (and an area holding only info notices) hide while the editor is open. Notice buttons are touch-target tall on coarse pointers.

Below 40em the confirm, settings and print dialogs are bottom sheets inside the safe areas. On touch, opening a dialog focuses the dialog itself rather than its default button (`focusOpened`). The settings window hides the "Task editor panel" choice below 72em, where it has no effect.

## Code rules

- No comments of any kind.
- No numeric literal other than `-1`, `0`, `1` in an expression; every other number is a named constant.
- CSS values come from `styles/tokens.css` custom properties or a module's own `:root` token block.
- User-facing text is terse and factual.

## CSV format

`src/persistence/chartCsv.js` (`exportChartCsv`, `importChartCsv`, `csvDelimiterFor`, `csvFilename`), with helpers in `chartCsvFormat.js`, `chartCsvRead.js` and `chartCsvImport.js`, and the codec in `csvText.js` and `csvValues.js`.

The file is UTF-8 with a BOM and CRLF line endings. The delimiter is `,`, or `;` where the locale's decimal mark is a comma. Columns, in order:

`Type, #, Name, Group, Parent #, Owner, Start, Finish, Days, Depends on, Not before, Status, Progress %, Cost, Notes, Colour, Skip weekends, ID, Exported`

Rows:
- One `Project` row.
- Each `Group` row, followed by its `Task` and `Milestone` rows in outline order.

Cell rules:
- Dates are written `YYYY-MM-DD`.
- `Depends on` holds task numbers joined by `; `.
- Text that a spreadsheet would read as a formula gets a leading `'`.
- `Exported` holds `start|finish|days` as written, and `revision:<sha256>` on the Project row.

On import, Start, Finish and Days count as changed only when they differ from that row's `Exported` value. A changed Start pins the task only when it is later than the task would otherwise start. Every other field is compared with the stored value.

The import must hold up against what spreadsheets do to a file:
- Dates rewritten in a local format (the day/month order is decided once per file).
- Semicolons instead of commas, and stripped quotes.
- Windows-1252 saves.
- Sorted rows (order is kept), copied rows (added as new tasks), and deleted rows. Deleted rows remove their tasks only when the revision matches.
- Deleted columns (the field is left alone).

Repairs become warnings. Cycles, parent loops and unreadable values are errors. The full rules and their reasons are in `tests/chartCsv.test.js`.

## Group gaps and empty rows

Format version 4 adds `gapRows` to every group: a whole number from `GAP_ROWS_MIN` (0) to `GAP_ROWS_MAX` (50) of empty rows above the group. Version 2 and 3 files are upgraded on load with no gaps. `buildRows` adds the gaps to each row's `top`, so the list and the chart stay lined up; `rowsHeight(rows)` is the bottom of the last row. The group editor has a "Space above" field, and the CSV carries it in the `Space above` column on Group rows.

Below the last group the chart keeps growing: when the board is scrolled to within `EDGE_EXTEND_PX` of the bottom, `extendTimeline('below', rows)` adds a screen of empty rows (`viewModel.emptyRows`). Like the extra days before and after, this is not saved and resets when another chart opens.
