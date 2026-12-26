const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const EVENT_PREFIX = 'on';

const isRenderable = (child) => child !== null && child !== undefined && child !== false;

const applyProps = (node, props) => {
  for (const [key, value] of Object.entries(props ?? {})) {
    if (!isRenderable(value)) continue;
    if (key.startsWith(EVENT_PREFIX) && typeof value === 'function') {
      node.addEventListener(key.slice(EVENT_PREFIX.length).toLowerCase(), value);
    } else if (key === 'dataset') {
      Object.assign(node.dataset, value);
    } else if (key === 'style' && typeof value === 'object') {
      for (const [property, propertyValue] of Object.entries(value)) {
        node.style.setProperty(property, propertyValue);
      }
    } else if (!(node instanceof SVGElement) && key in node) {
      node[key] = value;
    } else {
      node.setAttribute(key, value === true ? '' : String(value));
    }
  }
  return node;
};

const appendChildren = (node, children) => {
  node.append(...children.flat(Infinity).filter(isRenderable));
  return node;
};

export const html = (tag, props, ...children) =>
  appendChildren(applyProps(document.createElement(tag), props), children);

export const svg = (tag, props, ...children) =>
  appendChildren(applyProps(document.createElementNS(SVG_NAMESPACE, tag), props), children);

export const mount = (host, ...children) => {
  host.replaceChildren(...children.flat(Infinity).filter(isRenderable));
  return host;
};
