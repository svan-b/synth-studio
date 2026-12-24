/**
 * A small reader for XML, enough for sheet music files.
 *
 * The browser has a reader of its own, but it is not there where the tests
 * run, and one reader that behaves the same everywhere is worth more than a
 * hundred lines saved. It keeps elements, attributes and text. Comments,
 * processing instructions and the document type are passed over, and nothing
 * outside the file is ever fetched.
 */

export interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  /** The text directly inside it. */
  text: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decode(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (whole, code: string) => {
    if (code[0] !== '#') return ENTITIES[code] ?? whole;
    const n = code[1] === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}

const ATTR_RE = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Read a document and return its outermost element. Throws when the text is not XML. */
export function parseXml(src: string): XmlNode {
  const root: XmlNode = { name: '', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  let i = 0;
  const skipTo = (end: string, from: number) => {
    const at = src.indexOf(end, from);
    if (at < 0) throw new Error('The file ends in the middle of something');
    return at + end.length;
  };
  while (i < src.length) {
    const open = src.indexOf('<', i);
    const top = stack[stack.length - 1];
    if (open < 0) break;
    if (open > i && stack.length > 1) top.text += decode(src.slice(i, open));
    if (src.startsWith('<!--', open)) {
      i = skipTo('-->', open + 4);
    } else if (src.startsWith('<![CDATA[', open)) {
      i = skipTo(']]>', open + 9);
      top.text += src.slice(open + 9, i - 3);
    } else if (src.startsWith('<?', open)) {
      i = skipTo('?>', open + 2);
    } else if (src.startsWith('<!', open)) {
      // A document type can carry a list of its own in square brackets, with more of these signs in it.
      const close = src.indexOf('>', open);
      const list = src.indexOf('[', open);
      i = list >= 0 && list < close ? skipTo('>', skipTo(']', list)) : skipTo('>', open);
    } else if (src[open + 1] === '/') {
      i = skipTo('>', open);
      const name = src.slice(open + 2, i - 1).trim();
      if (stack.length < 2 || top.name !== name) throw new Error(`Out of place: </${name}>`);
      stack.pop();
    } else {
      // The end of the tag is the first sign that closes it outside of quotes.
      let end = open + 1;
      let quote = '';
      for (; end < src.length; end++) {
        const c = src[end];
        if (quote) {
          if (c === quote) quote = '';
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '>') break;
      }
      if (end >= src.length) throw new Error('The file ends in the middle of a tag');
      const single = src[end - 1] === '/';
      const body = src.slice(open + 1, single ? end - 1 : end);
      const name = /^[^\s/>]+/.exec(body)?.[0] ?? '';
      if (!name) throw new Error('A tag with no name');
      const node: XmlNode = { name, attrs: {}, children: [], text: '' };
      if (body.length > name.length) {
        ATTR_RE.lastIndex = name.length;
        for (let m = ATTR_RE.exec(body); m; m = ATTR_RE.exec(body)) node.attrs[m[1]] = decode(m[2] ?? m[3] ?? '');
      }
      top.children.push(node);
      if (!single) stack.push(node);
      i = end + 1;
    }
  }
  if (stack.length > 1) throw new Error(`Never closed: <${stack[stack.length - 1].name}>`);
  const first = root.children[0];
  if (!first) throw new Error('Nothing in the file');
  return first;
}

/** The first child with this name, or undefined. A path such as "work/work-title" goes down a level at a time. */
export function child(node: XmlNode | undefined, path: string): XmlNode | undefined {
  let at = node;
  for (const name of path.split('/')) at = at?.children.find((c) => c.name === name);
  return at;
}

export function children(node: XmlNode | undefined, name: string): XmlNode[] {
  return node ? node.children.filter((c) => c.name === name) : [];
}

/** The text of a child, trimmed, or null where there is none. */
export function textOf(node: XmlNode | undefined, path: string): string | null {
  const t = child(node, path)?.text.trim();
  return t ? t : null;
}

/** The number in a child, or null where there is none. */
export function numberOf(node: XmlNode | undefined, path: string): number | null {
  const t = textOf(node, path);
  if (t === null) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
