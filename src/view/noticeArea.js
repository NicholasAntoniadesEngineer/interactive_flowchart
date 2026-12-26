import { html } from './dom.js';
import { icon } from './icons.js';
import { reconcileChildren } from './reconcile.js';

const TONE_ROLES = Object.freeze({ error: 'alert', warning: 'status', info: 'status' });
const ACTION_TIPS = Object.freeze({
  remove: 'Remove the unreadable draft from this browser',
  keep: 'Keep the draft as a separate local chart',
  delete: 'Delete the draft from this browser',
  'use-repository': 'Drop the draft and show the repository file',
  'keep-draft': 'Keep the draft and base it on the new repository file',
  export: 'Download this chart as a .json file',
});

const actionTip = (action) => action.tip ?? ACTION_TIPS[action.id] ?? action.label;

const buildNotice = (notice, actions) =>
  html(
    'div',
    {
      class: 'notice',
      role: TONE_ROLES[notice.tone],
      dataset: { tone: notice.tone, noticeId: notice.id },
    },
    html(
      'div',
      { class: 'notice-text' },
      html('strong', { class: 'notice-title' }, notice.title),
      notice.message ? html('span', { class: 'notice-message' }, notice.message) : null,
    ),
    notice.actions.length > 0
      ? html(
          'div',
          { class: 'notice-actions' },
          notice.actions.map((action) =>
            html(
              'button',
              {
                type: 'button',
                class: 'button',
                'data-tip': actionTip(action),
                onClick: () => actions.resolveNotice(notice.id, action.id),
              },
              action.label,
            ),
          ),
        )
      : null,
    html(
      'button',
      {
        type: 'button',
        class: 'button button-ghost button-icon notice-dismiss',
        'aria-label': 'Dismiss',
        'data-tip': 'Dismiss this notice',
        onClick: () => actions.dismissNotice(notice.id),
      },
      icon('close'),
    ),
  );

export const createNoticeArea = ({ host, actions }) => {
  let rendered = new Map();

  return {
    render(viewModel) {
      const next = new Map(
        viewModel.notices.map((notice) => [
          notice.id,
          rendered.get(notice.id) ?? buildNotice(notice, actions),
        ]),
      );
      const elements = [...next.values()];
      reconcileChildren(host, elements);
      host.hidden = elements.length === 0;
      rendered = next;
    },
  };
};
