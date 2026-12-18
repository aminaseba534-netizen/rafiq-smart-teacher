const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'marker',
  'lineargradient',
  'radialgradient',
  'stop',
  'pattern',
  'title',
  'desc',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'viewbox',
  'xmlns',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-opacity',
  'opacity',
  'transform',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'font-size',
  'font-weight',
  'font-family',
  'font-style',
  'letter-spacing',
  'direction',
  'dx',
  'dy',
  'marker-end',
  'marker-start',
  'marker-mid',
  'id',
  'refx',
  'refy',
  'markerwidth',
  'markerheight',
  'markerunits',
  'orient',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientunits',
  'patternunits',
  'preserveaspectratio',
  'data-hotspot',
]);

const DANGEROUS_ATTR_VALUE = /(javascript:|vbscript:|data:text\/html|expression\(|url\(\s*['"]?\s*https?:)/i;

function sanitizeElementTree(node: Element, doc: XMLDocument): Element | null {
  const tagName = node.tagName.toLowerCase();
  if (!ALLOWED_SVG_TAGS.has(tagName)) {
    return null;
  }

  const cleanEl = doc.createElementNS('http://www.w3.org/2000/svg', node.tagName);

  for (const attr of Array.from(node.attributes)) {
    const attrNameLower = attr.name.toLowerCase();
    if (attrNameLower.startsWith('on')) continue;
    if (attrNameLower === 'style' || attrNameLower === 'href' || attrNameLower === 'xlink:href') {
      continue;
    }
    if (!ALLOWED_SVG_ATTRS.has(attrNameLower)) continue;
    if (DANGEROUS_ATTR_VALUE.test(attr.value)) continue;
    cleanEl.setAttribute(attr.name, attr.value);
  }

  if (tagName === 'svg') {
    if (!cleanEl.getAttribute('viewBox')) {
      const w = cleanEl.getAttribute('width') || '420';
      const h = cleanEl.getAttribute('height') || '220';
      const wNum = Number.parseFloat(w) || 420;
      const hNum = Number.parseFloat(h) || 220;
      cleanEl.setAttribute('viewBox', `0 0 ${wNum} ${hNum}`);
    }
    cleanEl.removeAttribute('width');
    cleanEl.removeAttribute('height');
    cleanEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cleanEl.setAttribute('role', 'img');
  }

  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const textContent = child.textContent ?? '';
      if (textContent) {
        cleanEl.appendChild(doc.createTextNode(textContent));
      }
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const sanitizedChild = sanitizeElementTree(child as Element, doc);
      if (sanitizedChild) {
        cleanEl.appendChild(sanitizedChild);
      }
    }
  }

  return cleanEl;
}

export function sanitizeSvgDiagram(rawSvg?: string): string {
  const input = (rawSvg ?? '').trim();
  if (!input) return '';

  const startIdx = input.toLowerCase().indexOf('<svg');
  const endIdx = input.toLowerCase().lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return '';
  }

  const candidate = input.slice(startIdx, endIdx + 6);

  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') {
    return '';
  }

  try {
    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(candidate, 'image/svg+xml');
    if (parsedDoc.querySelector('parsererror')) {
      return '';
    }
    const root = parsedDoc.documentElement;
    if (!root || root.tagName.toLowerCase() !== 'svg') {
      return '';
    }

    const cleanDoc = parser.parseFromString('<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml');
    const cleanRoot = sanitizeElementTree(root, cleanDoc);
    if (!cleanRoot || cleanRoot.children.length === 0) {
      return '';
    }

    const serializer = new XMLSerializer();
    return serializer.serializeToString(cleanRoot);
  } catch {
    return '';
  }
}
