const HEX_RADIX = 16;
const BYTE_HEX_WIDTH = 2;

export const sha256Hex = async (text) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(HEX_RADIX).padStart(BYTE_HEX_WIDTH, '0'))
    .join('');
};
