const LIFT_PROPERTY = '--inspector-keyboard-lift';
const TEXT_ENTRY_SELECTOR =
  'textarea, input:is([type="text"], [type="number"], [type="search"], [type="email"], [type="url"], [type="tel"])';

export const keyboardOverlap = ({ layoutBottom, viewportTop, viewportHeight }) =>
  Math.max(0, Math.round(layoutBottom - viewportTop - viewportHeight));

const isTextEntry = (element) => element instanceof Element && element.matches(TEXT_ENTRY_SELECTOR);

export const createKeyboardLift = ({ host, isActive, onChange }) => {
  const viewport = window.visualViewport;
  let lift = 0;

  const typing = () => host.contains(document.activeElement) && isTextEntry(document.activeElement);

  const measure = () => {
    const next =
      typing() && isActive()
        ? keyboardOverlap({
            layoutBottom: host.getBoundingClientRect().bottom,
            viewportTop: viewport.offsetTop,
            viewportHeight: viewport.height,
          })
        : 0;
    if (next === lift) return;
    lift = next;
    host.style.setProperty(LIFT_PROPERTY, `${lift}px`);
    onChange();
  };

  const measureSoon = () => requestAnimationFrame(measure);

  viewport.addEventListener('resize', measure);
  viewport.addEventListener('scroll', measure);
  host.addEventListener('focusin', measure);
  host.addEventListener('focusout', measureSoon);

  return { lift: () => lift };
};
