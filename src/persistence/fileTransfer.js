import { parseChartText, serializeChart } from '../domain/chartSchema.js';

const JSON_MEDIA_TYPE = 'application/json';
const SLUG_FALLBACK = 'chart';
const REVOKE_DELAY_MS = 1000;

export const slugify = (text) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || SLUG_FALLBACK;

export const exportFilename = (chart, origin) =>
  origin.kind === 'repository' ? origin.file : `${slugify(chart.title)}.json`;

export const DECLINED_SAVE = 'declined';

export class FileSaveError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'FileSaveError';
    this.code = code;
  }
}

const anchorSaver = (page) => async ({ filename, text, mediaType }) => {
  const url = URL.createObjectURL(new Blob([text], { type: mediaType }));
  const anchor = Object.assign(page.createElement('a'), { href: url, download: filename });
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
};

const viewerSaver = (claude) => async ({ filename, text }) => {
  const downloads = await claude.use('downloads');
  if (!downloads) throw new FileSaveError('unavailable', 'Saving files is not available in this view');
  try {
    await downloads.save({ filename, data: text });
  } catch (error) {
    throw new FileSaveError(error?.code ?? 'unavailable', error?.message ?? String(error));
  }
};

export const createFileSaver = (host) =>
  typeof host.claude?.use === 'function' ? viewerSaver(host.claude) : anchorSaver(host.document);

export const chartFile = (chart, filename) => ({
  filename,
  text: serializeChart(chart),
  mediaType: JSON_MEDIA_TYPE,
});

export const readChartFile = async (file) => parseChartText(await file.text());
