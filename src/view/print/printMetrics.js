const PIXEL_SUFFIX = 'px';

const LENGTH_PROPERTIES = Object.freeze({
  rowHeight: '--print-row-height',
  scaleBand: '--print-scale-band',
  labelMax: '--print-label-max',
  weekMin: '--print-week-min',
  monthNameMin: '--print-month-name-min',
  monthLongMin: '--print-month-long-min',
  barInset: '--print-bar-inset',
  summaryThickness: '--print-summary-thickness',
  summaryTick: '--print-summary-tick',
  groupThickness: '--print-group-thickness',
  milestoneRadius: '--print-milestone-radius',
  pinSize: '--print-pin-size',
  linkGap: '--print-link-gap',
  arrowSize: '--print-arrow-size',
  hatchGap: '--print-hatch-gap',
  markOffset: '--print-mark-offset',
  scaleInset: '--print-scale-inset',
});

const NUMBER_PROPERTIES = Object.freeze({
  labelShare: '--print-label-share',
  rowStretch: '--print-row-stretch',
});

const readValue = (style, property) => {
  const value = style.getPropertyValue(property).trim();
  if (!value) throw new Error(`Print style ${property} is missing`);
  return value;
};

const readLength = (style, property) => {
  const value = readValue(style, property);
  if (!value.endsWith(PIXEL_SUFFIX)) {
    throw new Error(`Print style ${property} did not resolve to pixels: "${value}"`);
  }
  return Number.parseFloat(value);
};

const readNumber = (style, property) => {
  const value = Number.parseFloat(readValue(style, property));
  if (!Number.isFinite(value)) throw new Error(`Print style ${property} is not a number`);
  return value;
};

export const readPrintMetrics = (element) => {
  const style = getComputedStyle(element);
  return Object.freeze({
    ...Object.fromEntries(
      Object.entries(LENGTH_PROPERTIES).map(([key, property]) => [key, readLength(style, property)]),
    ),
    ...Object.fromEntries(
      Object.entries(NUMBER_PROPERTIES).map(([key, property]) => [key, readNumber(style, property)]),
    ),
  });
};
