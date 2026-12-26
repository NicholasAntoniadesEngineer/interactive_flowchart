import { isPhoneShell } from '../../app/shellClass.js';
import { openingDay } from '../timeline/scrollAnchor.js';
import { boardFlag } from './boardFlags.js';

const PANES_FLAG = '--board-panes';
const SINGLE_PANE = 'single';
const TIMELINE_PANE = 'timeline';

export const createPaneScroll = ({ board, timeline, onPaneShown }) => {
  let latest = null;
  let shownPane = null;
  let documentKey = null;
  let timelineLeft = null;
  let opening = false;
  let frame = 0;

  board.addEventListener(
    'scroll',
    () => {
      if (frame === 0 && shownPane === TIMELINE_PANE) timelineLeft = board.scrollLeft;
    },
    { passive: true },
  );

  const showSinglePane = () => {
    if (latest.mobilePane === TIMELINE_PANE) {
      if (timelineLeft === null) timeline.scrollToDay(openingDay(latest));
      else board.scrollLeft = timelineLeft;
    }
    onPaneShown();
  };

  const settle = () => {
    frame = 0;
    const open = opening;
    opening = false;
    if (boardFlag(board, PANES_FLAG) === SINGLE_PANE) showSinglePane();
    else if (open && isPhoneShell(latest.shellClass)) timeline.scrollToDay(openingDay(latest));
  };

  const schedule = () => {
    if (frame === 0) frame = requestAnimationFrame(settle);
  };

  return {
    render(viewModel) {
      latest = viewModel;
      if (viewModel.document.key !== documentKey) {
        const switched = documentKey !== null;
        documentKey = viewModel.document.key;
        timelineLeft = null;
        opening = true;
        if (switched && !isPhoneShell(viewModel.shellClass)) timeline.scrollToDay(viewModel.schedule.projectStart);
        schedule();
      }
      if (viewModel.mobilePane === shownPane) return;
      shownPane = viewModel.mobilePane;
      schedule();
    },
  };
};
