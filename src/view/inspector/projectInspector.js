import { renameChart, setProjectStart, setSkipWeekends } from '../../domain/chartEdits.js';
import {
  DOCUMENT_STATUS_LABELS,
  formatDateRange,
  formatFullDate,
  formatTimestamp,
  formatWorkdays,
  joinSummary,
} from '../format.js';
import { actionRow, button, checkbox, field, fieldGrid, readout, section, textInput } from './fields.js';
import { formatTaskCount } from './inspectorFormat.js';
import { parseRequiredDate, parseRequiredText, projectSummary } from './inspectorModel.js';
import { detailFact, peekRow, rangeFact } from './phoneFrame.js';

const START_NAME = 'project-start';
const START_TIP = 'Earliest date any task can start';
const WEEKENDS_NAME = 'skip-weekends';

const startInput = (chart, context) =>
  textInput(context, {
    name: START_NAME,
    type: 'date',
    value: chart.projectStart,
    tip: 'Pick the project start date',
    parse: parseRequiredDate,
    apply: (projectStart) =>
      context.edit('Change project start', (current) => setProjectStart(current, projectStart)),
  });

const weekendsToggle = (chart, context, label) =>
  checkbox({
    name: WEEKENDS_NAME,
    label,
    toggle: true,
    checked: chart.skipWeekends,
    tip: 'Turn weekend skipping on or off',
    onChange: (skipWeekends) =>
      context.edit(skipWeekends ? 'Skip weekends' : 'Include weekends', (current) =>
        setSkipWeekends(current, skipWeekends),
      ),
  });

const scheduleSection = (chart, context) =>
  section(
    'Schedule',
    fieldGrid(
      field(context, {
        name: START_NAME,
        label: 'Start',
        tip: START_TIP,
        control: startInput(chart, context),
      }),
      field(context, {
        name: WEEKENDS_NAME,
        label: 'Skip weekends',
        tip: 'Count only Monday to Friday as workdays',
        control: weekendsToggle(chart, context, null),
      }),
    ),
  );

const summarySection = (summary) =>
  section(
    'Summary',
    readout([
      { term: 'Milestones', tip: 'Number of milestones', value: String(summary.milestoneCount) },
      { term: 'Critical', tip: 'Tasks with no slack', value: String(summary.criticalCount) },
      { term: 'Finish', tip: 'Last workday of the project', value: formatFullDate(summary.finish) },
    ]),
  );

const documentSection = (documentInfo) =>
  section(
    'Document',
    readout([
      {
        term: 'Status',
        tip: 'How this chart relates to the repository file',
        value: DOCUMENT_STATUS_LABELS[documentInfo.status],
      },
      { term: 'File', tip: 'Repository file name', value: documentInfo.file ?? 'None' },
      {
        term: 'Saved',
        tip: 'When your edits were last saved',
        value: documentInfo.savedAt ? formatTimestamp(documentInfo.savedAt) : 'Not saved',
      },
    ]),
  );

const titleInput = (chart, context) =>
  textInput(context, {
    name: 'name',
    value: chart.title,
    className: 'inspector-title-input',
    'aria-label': 'Chart title',
    tip: 'Rename the chart',
    parse: parseRequiredText,
    apply: (title) => context.edit('Rename chart', (current) => renameChart(current, title)),
  });

const phonePanel = (chart, documentInfo, summary, context) => ({
  color: null,
  facts: [
    rangeFact(summary.start, summary.finish),
    detailFact(formatWorkdays(summary.workdays), formatTaskCount(summary.taskCount)),
  ],
  factsTip: 'Project dates, length and task count',
  title: titleInput(chart, context),
  titleName: 'name',
  peek: [
    peekRow(
      {
        className: 'inspector-peek-extra',
        label: 'Start',
        labelFor: START_NAME,
        tip: START_TIP,
        error: context.errorFor(START_NAME),
      },
      startInput(chart, context),
    ),
  ],
  sections: [
    section('Schedule', weekendsToggle(chart, context, 'Skip weekends')),
    summarySection(summary),
    documentSection(documentInfo),
  ],
  navigation: false,
});

export const projectPanel = (viewModel, context) => {
  const { chart, document: documentInfo } = viewModel;
  const summary = projectSummary(chart, viewModel.schedule);
  if (context.phone) return phonePanel(chart, documentInfo, summary, context);
  return {
    kicker: 'Project',
    color: null,
    title: titleInput(chart, context),
    titleName: 'name',
    summary: joinSummary(
      formatDateRange(summary.start, summary.finish),
      formatWorkdays(summary.workdays),
      formatTaskCount(summary.taskCount),
    ),
    sections: [scheduleSection(chart, context), summarySection(summary), documentSection(documentInfo)],
    actions: actionRow(
      button({
        name: 'add-task',
        label: 'Add task',
        iconName: 'plus',
        tip: 'Add a task to the last group (N)',
        onClick: () => context.actions.addTask(),
      }),
    ),
  };
};
