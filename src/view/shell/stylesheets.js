const STYLESHEET_SELECTOR = 'link[rel="stylesheet"]';
const LOAD_EVENT = 'load';
const COMPLETE_STATE = 'complete';

export const missingStylesheets = (links) =>
  [...links].filter((link) => link.sheet === null).map((link) => link.getAttribute('href'));

const documentLoaded = (window) =>
  new Promise((resolve) => {
    if (window.document.readyState === COMPLETE_STATE) resolve();
    else window.addEventListener(LOAD_EVENT, resolve, { once: true });
  });

export const requireStylesheets = async (window) => {
  const links = window.document.querySelectorAll(STYLESHEET_SELECTOR);
  if (missingStylesheets(links).length > 0) await documentLoaded(window);
  const missing = missingStylesheets(links);
  if (missing.length > 0) throw new Error(`Stylesheet failed to load: ${missing.join(', ')}`);
};
