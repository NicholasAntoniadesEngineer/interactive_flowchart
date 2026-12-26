import { isPhoneShell } from '../../app/shellClass.js';
import { mount, svg } from '../dom.js';
import { installPressGuard } from '../pressGuard.js';
import { isDisplayed } from '../shell/boardFlags.js';
import { REGULAR_LAYOUT, barMetrics, compactLayout } from './barGeometry.js';
import { anchoredScrollLeft } from './columnResize.js';
import { ColumnResizer } from './columnResizer.js';
import { renderDependencies } from './dependencyLayer.js';
import { DragController } from './dragController.js';
import { createReadout } from './dragReadout.js';
import { createEdgeLabels } from './edgeLabels.js';
import { rememberFocus, restoreFocus } from './focusMemory.js';
import { todayOffset } from './gridModel.js';
import { renderPhaseLabels } from './phaseLabels.js';
import { renderPhaseSummaries } from './phaseSummaries.js';
import { installPan } from './panDrag.js';
import { installPinch } from './pinchZoom.js';
import { rowsHeight } from './rowLayout.js';
import { dayAtShare, leadScrollLeft } from './scrollAnchor.js';
import { renderTaskBars } from './taskBars.js';
import { renderDefs } from './timelineDefs.js';
import { renderGrid } from './timelineGrid.js';
import { pinMajorLabels, renderHeader } from './timelineHeader.js';
import { rescaleTime } from './timeScale.js';
import { renderZoomChip } from './zoomChip.js';
import { fitScrollLeft, fitZoom, pinchZoom } from './zoomMath.js';

const SCROLL_LEAD_DAYS = 2;
const CENTER_SHARE = 0.5;
const SCROLLABLE_OVERFLOW = new Set(['auto', 'scroll']);
const FILL_PROPERTY = '--timeline-fill-size';
const LEAD_PROPERTY = '--timeline-edge-lead';
const GUTTER_PROPERTY = '--timeline-edge-gutter';
const TOUCH_TARGET_PROPERTY = '--control-touch-size';
const COARSE_POINTER_QUERY = '(any-pointer: coarse)';
const COMPACT_BODY_CLASS = 'timeline-body--compact';
const COMPACT_HEADER_CLASS = 'timeline-header--compact';
const LINK_MODE = 'link';
const WHEEL_ZOOM_RATE = 0.003;
const EDGE_EXTEND_PX = 200;
const EXTEND_MIN_DAYS = 60;
const AFTER_SIDE = 'after';
const BEFORE_SIDE = 'before';
const BELOW_SIDE = 'below';
const HALF = 0.5;
const WHEEL_SETTLE_MS = 160;
const GESTURE_SOURCE = 'gesture';
const WHEEL_SOURCE = 'wheel';
const STEP_SOURCE = 'step';


const scrollableAncestor = (element) => {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (SCROLLABLE_OVERFLOW.has(getComputedStyle(node).overflowX)) return node;
  }
  throw new Error('Timeline has no scrollable ancestor');
};

const cssPixels = (element, property) => {
  const value = Number.parseFloat(getComputedStyle(element).getPropertyValue(property));
  if (!Number.isFinite(value)) throw new Error(`${property} is not a length`);
  return value;
};

const prepareHosts = (headerHost, bodyHost) => {
  headerHost.classList.add('timeline-header');
  bodyHost.classList.add('timeline-body');
  bodyHost.setAttribute('role', 'group');
  bodyHost.setAttribute('aria-label', 'Timeline');
  installPressGuard(headerHost);
  installPressGuard(bodyHost);
};

const fillBoard = (bodyHost, headerHost, scroller) => {
  const free = scroller.clientHeight - headerHost.getBoundingClientRect().height;
  bodyHost.style.setProperty(FILL_PROPERTY, `${Math.max(0, free)}px`);
};

const renderCanvas = ({ viewModel, sizes, layout, overlay, muted }) => {
  const { scale, rows, metrics } = viewModel;
  const height = rowsHeight(rows) + viewModel.emptyRows * metrics.rowHeight;
  const links = renderDependencies(viewModel, sizes, layout);
  return svg(
    'svg',
    {
      class: 'timeline-canvas',
      width: scale.width,
      height,
      viewBox: `0 0 ${scale.width} ${height}`,
    },
    renderDefs({ rowHeight: metrics.rowHeight, sizes }),
    renderGrid(viewModel, height),
    renderPhaseSummaries(viewModel, sizes),
    links.under,
    renderTaskBars(viewModel, sizes, { layout, muted }),
    links.over,
    overlay,
  );
};

const withPreview = (viewModel, preview) =>
  preview === null
    ? viewModel
    : { ...viewModel, scale: rescaleTime(viewModel.scale, preview.pixelsPerDay, preview.zoomId) };

export const createTimelineView = ({ headerHost, bodyHost, actions, touch, feedback }) => {
  prepareHosts(headerHost, bodyHost);
  const readout = createReadout();
  const edgeLabels = createEdgeLabels();
  const coarsePointer = matchMedia(COARSE_POINTER_QUERY);
  let current = null;
  let header = null;
  let scroller = null;
  let followRequested = false;
  let preview = null;
  let touchTarget = null;
  let edge = null;
  let pinch = null;
  let pinchFrame = 0;

  const extendAtEdges = () => {
    if (!current || !scroller || pinch !== null || preview !== null || controller.busy) return;
    const { scrollLeft, clientWidth, scrollWidth } = scroller;
    const { pixelsPerDay } = current.scale.level;
    const days = Math.max(EXTEND_MIN_DAYS, Math.ceil(clientWidth / pixelsPerDay));
    const { scrollTop, clientHeight, scrollHeight } = scroller;
    if (scrollTop + clientHeight >= scrollHeight - EDGE_EXTEND_PX) {
      actions.extendTimeline(BELOW_SIDE, Math.ceil(clientHeight / current.metrics.rowHeight));
    }
    if (scrollLeft + clientWidth >= scrollWidth - EDGE_EXTEND_PX) {
      actions.extendTimeline(AFTER_SIDE, days);
    } else if (scrollLeft <= EDGE_EXTEND_PX) {
      actions.extendTimeline(BEFORE_SIDE, days);
      scroller.scrollLeft = scrollLeft + days * pixelsPerDay;
    }
  };

  const requestFollow = () => {
    if (followRequested) return;
    followRequested = true;
    requestAnimationFrame(() => {
      followScroll();
      extendAtEdges();
    });
  };

  const ensureScroller = () => {
    if (scroller) return scroller;
    scroller = scrollableAncestor(bodyHost);
    scroller.addEventListener('scroll', requestFollow, { passive: true });
    const observer = new ResizeObserver(() => {
      fillBoard(bodyHost, headerHost, scroller);
      measureEdge();
      followScroll();
    });
    observer.observe(scroller);
    observer.observe(headerHost);
    return scroller;
  };

  const canvasViewport = () => {
    const board = ensureScroller();
    const left = board.getBoundingClientRect().left + board.clientLeft;
    const lead = isDisplayed(bodyHost) ? bodyHost.getBoundingClientRect().left - left + board.scrollLeft : 0;
    return { left, lead, width: board.clientWidth - lead };
  };

  const measureEdge = () => {
    if (!current || !isPhoneShell(current.shellClass) || !isDisplayed(bodyHost)) {
      edge = null;
      return;
    }
    const { lead } = canvasViewport();
    bodyHost.style.setProperty(LEAD_PROPERTY, `${lead}px`);
    edge = { lead, gutter: cssPixels(bodyHost, GUTTER_PROPERTY) };
  };

  const followScroll = () => {
    followRequested = false;
    if (!scroller) return;
    if (header) pinMajorLabels(header, scroller.scrollLeft);
    if (!edge) return;
    const { scrollLeft, scrollTop, clientWidth, clientHeight } = scroller;
    edgeLabels.place({
      visibleStart: scrollLeft + edge.gutter,
      visibleEnd: scrollLeft + clientWidth - edge.lead - edge.gutter,
      visibleTop: scrollTop,
      visibleBottom: scrollTop + clientHeight,
    });
  };

  const scrollCanvasTo = (left) => {
    ensureScroller().scrollTo({ left: Math.max(0, left) });
    followScroll();
  };

  const visibleDayAt = (share) =>
    dayAtShare({
      scale: current.scale,
      scrollLeft: ensureScroller().scrollLeft,
      visibleWidth: canvasViewport().width,
      share,
    });

  const showDayAt = (day, share) =>
    scrollCanvasTo(leadScrollLeft({ x: current.scale.x(day), visibleWidth: canvasViewport().width, share }));

  const mutedTest = () =>
    touch.mode().kind === LINK_MODE ? (taskId) => !touch.isLinkTarget(taskId) : () => false;

  const touchTargetSize = () => {
    touchTarget ??= cssPixels(document.documentElement, TOUCH_TARGET_PROPERTY);
    return touchTarget;
  };

  const revealTask = (taskId) => {
    const span = current.schedule.tasks.get(taskId);
    scrollCanvasTo(leadScrollLeft({ x: current.scale.x(span.start), visibleWidth: canvasViewport().width }));
  };

  const tapLabel = (taskId, pinned) => {
    if (touch.pick(taskId)) return;
    actions.selectTask(taskId);
    if (pinned) revealTask(taskId);
  };

  const zoomTo = (zoomId) => {
    const centerDay = visibleDayAt(CENTER_SHARE);
    actions.setZoom(zoomId);
    if (isPhoneShell(current.shellClass)) actions.setPixelsPerDay(zoomId, null);
    showDayAt(centerDay, CENTER_SHARE);
  };

  const fitToWidth = () => {
    const { projectStart, projectEnd } = current.schedule;
    const gutter = cssPixels(bodyHost, GUTTER_PROPERTY);
    const zoom = fitZoom({ projectStart, projectEnd, width: canvasViewport().width - gutter - gutter });
    actions.setZoom(zoom.zoomId);
    actions.setPixelsPerDay(zoom.zoomId, zoom.stored);
    scrollCanvasTo(fitScrollLeft({ startX: current.scale.x(projectStart), width: canvasViewport().width, gutter }));
  };

  const controller = new DragController({
    host: bodyHost,
    actions,
    readout,
    touch,
    feedback,
    scroller: ensureScroller,
    viewport: () => {
      const { left, lead } = canvasViewport();
      return { start: left + lead, end: left + ensureScroller().clientWidth };
    },
  });

  const draw = () => {
    const viewModel = withPreview(current, preview);
    const compact = isPhoneShell(viewModel.shellClass);
    bodyHost.classList.toggle(COMPACT_BODY_CLASS, compact);
    headerHost.classList.toggle(COMPACT_HEADER_CLASS, compact);
    if (!compact) bodyHost.style.removeProperty(LEAD_PROPERTY);
    const focusKey = rememberFocus(bodyHost);
    const sizes = barMetrics(viewModel.metrics.rowHeight, { coarse: coarsePointer.matches, compact });
    const layout = compact ? compactLayout(touchTargetSize()) : REGULAR_LAYOUT;
    const muted = mutedTest();
    const overlay = svg('g', { class: 'timeline-overlay', 'aria-hidden': 'true' });
    const canvas = renderCanvas({ viewModel, sizes, layout, overlay, muted });
    header = renderHeader(viewModel, { resizable: !compact });
    const board = ensureScroller();
    const { scrollTop, scrollLeft } = board;
    mount(headerHost, header, compact && renderZoomChip({ zoomId: viewModel.scale.level.id, zoomTo, fit: fitToWidth }));
    mount(
      bodyHost,
      canvas,
      compact && edgeLabels.render({ viewModel, sizes, layout, muted, onTap: tapLabel }),
      renderPhaseLabels(viewModel, { actions, touch }),
      readout,
    );
    if (board.scrollTop !== scrollTop) board.scrollTop = scrollTop;
    if (board.scrollLeft !== scrollLeft) board.scrollLeft = scrollLeft;
    controller.attach({ viewModel, canvas, overlay, sizes });
    resizer.attach(viewModel.scale);
    restoreFocus(bodyHost, focusKey);
    measureEdge();
    followScroll();
    requestAnimationFrame(extendAtEdges);
  };

  const showPreview = (next, { quiet = false } = {}) => {
    preview = next;
    if (!quiet && current) draw();
  };

  const resizer = new ColumnResizer({
    host: headerHost,
    actions,
    preview: (pixelsPerDay, options) =>
      showPreview(pixelsPerDay === null ? null : { zoomId: current.scale.level.id, pixelsPerDay }, options),
    scroller: ensureScroller,
  });

  const pinchLeft = (zoom) =>
    anchoredScrollLeft({
      scrollLeft: pinch.scrollLeft,
      anchorDay: pinch.anchorDay,
      scaleStart: pinch.scaleStart,
      from: pinch.pixelsPerDay,
      to: zoom.pixelsPerDay,
    });

  const drawPinch = () => {
    pinchFrame = 0;
    if (!pinch?.zoom) return;
    showPreview({ zoomId: pinch.zoom.zoomId, pixelsPerDay: pinch.zoom.pixelsPerDay });
    ensureScroller().scrollLeft = pinchLeft(pinch.zoom);
    followScroll();
  };

  const beginZoom = (anchorDay, source) => {
    controller.cancel();
    const { scale } = current;
    pinch = {
      source,
      pixelsPerDay: scale.level.pixelsPerDay,
      scaleStart: scale.start,
      scrollLeft: ensureScroller().scrollLeft,
      anchorDay,
      zoom: null,
    };
  };

  const pointerDay = (clientX) =>
    current.scale.start + (clientX - bodyHost.getBoundingClientRect().left) / current.scale.level.pixelsPerDay;

  const updateZoom = (factor) => {
    pinch.zoom = pinchZoom({ pixelsPerDay: pinch.pixelsPerDay, factor });
    if (pinchFrame === 0) pinchFrame = requestAnimationFrame(drawPinch);
  };

  const finishZoom = (factor) => {
    cancelAnimationFrame(pinchFrame);
    pinchFrame = 0;
    const zoom = pinchZoom({ pixelsPerDay: pinch.pixelsPerDay, factor });
    const left = pinchLeft(zoom);
    pinch = null;
    showPreview(null, { quiet: true });
    actions.setZoom(zoom.zoomId);
    actions.setPixelsPerDay(zoom.zoomId, zoom.stored);
    ensureScroller().scrollLeft = left;
    followScroll();
  };

  let wheelFactor = 1;
  let wheelTimer = 0;

  const finishWheel = () => {
    wheelTimer = 0;
    if (pinch?.source === WHEEL_SOURCE) finishZoom(wheelFactor);
  };

  installPinch({
    hosts: [headerHost, bodyHost],
    enabled: () => current !== null,
    onStart: ({ x }) => {
      if (pinch?.source === WHEEL_SOURCE) {
        clearTimeout(wheelTimer);
        finishWheel();
      }
      beginZoom(pointerDay(x), GESTURE_SOURCE);
    },
    onChange: updateZoom,
    onEnd: finishZoom,
  });

  const onZoomWheel = (wheelEvent) => {
    if (!(wheelEvent.ctrlKey || wheelEvent.metaKey) || current === null) return;
    wheelEvent.preventDefault();
    if (pinch?.source === GESTURE_SOURCE) return;
    if (pinch === null) {
      beginZoom(pointerDay(wheelEvent.clientX), WHEEL_SOURCE);
      wheelFactor = 1;
    }
    wheelFactor *= Math.exp(-wheelEvent.deltaY * WHEEL_ZOOM_RATE);
    updateZoom(wheelFactor);
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(finishWheel, WHEEL_SETTLE_MS);
  };
  for (const host of [headerHost, bodyHost]) host.addEventListener('wheel', onZoomWheel, { passive: false });

  const zoomRowsBy = (factor, clientY = null) => {
    if (current === null) return;
    const board = ensureScroller();
    const anchorY = clientY === null ? board.clientHeight * HALF : clientY - board.getBoundingClientRect().top;
    const contentY = board.scrollTop + anchorY;
    const before = current.metrics.rowHeight;
    actions.setRowScale(current.rowScale * factor);
    board.scrollTop = Math.max(0, contentY * (current.metrics.rowHeight / before) - anchorY);
  };

  let rowWheelFactor = 1;
  let rowWheelY = null;
  let rowWheelFrame = 0;

  const onRowWheel = (wheelEvent) => {
    if (!wheelEvent.altKey || wheelEvent.ctrlKey || wheelEvent.metaKey || current === null) return;
    wheelEvent.preventDefault();
    rowWheelFactor *= Math.exp(-(wheelEvent.deltaY || wheelEvent.deltaX) * WHEEL_ZOOM_RATE);
    rowWheelY = wheelEvent.clientY;
    if (rowWheelFrame !== 0) return;
    rowWheelFrame = requestAnimationFrame(() => {
      rowWheelFrame = 0;
      const factor = rowWheelFactor;
      rowWheelFactor = 1;
      zoomRowsBy(factor, rowWheelY);
    });
  };
  for (const host of [headerHost, bodyHost]) host.addEventListener('wheel', onRowWheel, { passive: false });

  const zoomBy = (factor) => {
    if (current === null || pinch !== null) return;
    beginZoom(visibleDayAt(CENTER_SHARE), STEP_SOURCE);
    finishZoom(factor);
  };

  const render = (viewModel) => {
    current = viewModel;
    draw();
  };

  coarsePointer.addEventListener('change', () => {
    if (current) draw();
  });

  const scrollToDay = (day) => {
    if (!current) throw new Error('Timeline scrolled before first render');
    const { scale } = current;
    if (!isPhoneShell(current.shellClass)) {
      scrollCanvasTo(scale.x(day - SCROLL_LEAD_DAYS));
      return;
    }
    scrollCanvasTo(leadScrollLeft({ x: todayOffset(scale, day), visibleWidth: canvasViewport().width }));
  };

  installPan({ hosts: [headerHost, bodyHost], scroller: ensureScroller, root: document.documentElement });

  const zoomBoth = (factor) => {
    zoomBy(factor);
    zoomRowsBy(factor);
  };

  return { render, scrollToDay, fitToWidth, zoomTo, zoomBy, zoomRowsBy, zoomBoth };
};
