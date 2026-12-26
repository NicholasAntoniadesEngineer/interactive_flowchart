const GLYPH_WIDTH_RATIO = 0.52;
const PADDING_SIDES = 2;

export const estimateTextWidth = (text, basePixels) => text.length * basePixels * GLYPH_WIDTH_RATIO;

export const fitsWithin = ({ text, width, basePixels, padding }) =>
  estimateTextWidth(text, basePixels) + padding * PADDING_SIDES <= width;
