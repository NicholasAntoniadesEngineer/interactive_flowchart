const RED_OFFSET = 1;
const GREEN_OFFSET = 3;
const BLUE_OFFSET = 5;
const CHANNEL_DIGITS = 2;
const HEX_RADIX = 16;
const CHANNEL_MAX = 255;
const LINEAR_THRESHOLD = 0.04045;
const LINEAR_DIVISOR = 12.92;
const ENCODED_THRESHOLD = 0.0031308;
const GAMMA_OFFSET = 0.055;
const GAMMA_SCALE = 1.055;
const GAMMA_EXPONENT = 2.4;
const RED_WEIGHT = 0.2126;
const GREEN_WEIGHT = 0.7152;
const BLUE_WEIGHT = 0.0722;
const CONTRAST_OFFSET = 0.05;
const PROGRESS_LIGHT = 0.45;
const WHITE_LUMINANCE = 1;
const BLACK_LUMINANCE = 0;

const channelsOf = (hex) =>
  [RED_OFFSET, GREEN_OFFSET, BLUE_OFFSET].map(
    (offset) => Number.parseInt(hex.slice(offset, offset + CHANNEL_DIGITS), HEX_RADIX) / CHANNEL_MAX,
  );

const toLinear = (value) =>
  value <= LINEAR_THRESHOLD
    ? value / LINEAR_DIVISOR
    : ((value + GAMMA_OFFSET) / GAMMA_SCALE) ** GAMMA_EXPONENT;

const toEncoded = (value) =>
  value <= ENCODED_THRESHOLD
    ? value * LINEAR_DIVISOR
    : GAMMA_SCALE * value ** (1 / GAMMA_EXPONENT) - GAMMA_OFFSET;

const luminance = ([red, green, blue]) =>
  RED_WEIGHT * red + GREEN_WEIGHT * green + BLUE_WEIGHT * blue;

const contrast = (left, right) =>
  (Math.max(left, right) + CONTRAST_OFFSET) / (Math.min(left, right) + CONTRAST_OFFSET);

export const barPalette = (hex) => {
  const fill = channelsOf(hex).map(toLinear);
  const progress = fill.map((channel) => channel * PROGRESS_LIGHT);
  const shades = [luminance(fill), luminance(progress)];
  const lightContrast = Math.min(...shades.map((shade) => contrast(shade, WHITE_LUMINANCE)));
  const darkContrast = Math.min(...shades.map((shade) => contrast(shade, BLACK_LUMINANCE)));
  const [red, green, blue] = progress.map((channel) => Math.round(toEncoded(channel) * CHANNEL_MAX));
  return Object.freeze({
    progress: `rgb(${red} ${green} ${blue})`,
    ink: lightContrast >= darkContrast ? 'light' : 'dark',
  });
};
