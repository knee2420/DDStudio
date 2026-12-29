import { decodeEntities, type XmlElement } from './xml';

/** 닫지 않는 태그 */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
/** 이것이 열리면 열려 있던 문단은 끝난 것이다 */
const ENDS_PARAGRAPH = new Set(['address', 'article', 'aside', 'blockquote', 'center', 'details', 'div', 'dl', 'fieldset', 'figure', 'figcaption', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul']);
/** 닫는 태그를 자주 빼는 것들. 새로 열리면 앞의 것을 닫는데, 바깥 틀(`until`)은 넘지 않는다 */
const ENDS: Readonly<Record<string, { closes: readonly string[]; until: readonly string[] }>> = {
  li: { closes: ['li'], until: ['ul', 'ol'] },
  dt: { closes: ['dt', 'dd'], until: ['dl'] },
  dd: { closes: ['dt', 'dd'], until: ['dl'] },
  td: { closes: ['td', 'th'], until: ['tr', 'table'] },
  th: { closes: ['td', 'th'], until: ['tr', 'table'] },
  tr: { closes: ['tr'], until: ['table'] },
  thead: { closes: ['thead', 'tbody', 'tfoot'], until: ['table'] },
  tbody: { closes: ['thead', 'tbody', 'tfoot'], until: ['table'] },
  tfoot: { closes: ['thead', 'tbody', 'tfoot'], until: ['table'] },
  option: { closes: ['option'], until: ['select'] },
};
const TABLE_PARTS = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'html', 'body']);

const ENTITIES: Readonly<Record<string, string>> = {
  copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›', sbquo: '‚', bdquo: '„',
  middot: '·', bull: '•', sect: '§', para: '¶', dagger: '†', Dagger: '‡', deg: '°', plusmn: '±', times: '×', divide: '÷', minus: '−', ne: '≠', le: '≤', ge: '≥', asymp: '≈', infin: '∞', frac12: '½', frac14: '¼', frac34: '¾', sup2: '²', sup3: '³', micro: 'µ',
  larr: '←', uarr: '↑', rarr: '→', darr: '↓', harr: '↔', rArr: '⇒', hArr: '⇔', cent: '¢', pound: '£', yen: '¥', euro: '€', ensp: ' ', emsp: ' ', thinsp: ' ', zwnj: '', zwj: '', shy: '',
};

const TOKEN = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<(script|style)\b[\s\S]*?(?:<\/\2\s*>|$)|<(\/?)([a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi;
const ATTRIBUTE = /([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

/** 웹 문서를 읽는다. 닫지 않은 태그가 있어도 글을 잃지 않는다. 이름은 소문자로 맞춘다 */
export function parseHtmlTree(source: string): XmlElement {
  const root: XmlElement = { name: '', attributes: {}, children: [] };
  const open = [root];
  /** 가장 안쪽의 그것까지 닫는다. 열린 적이 없거나 `until`이 먼저 나오면 그대로 둔다 */
  const close = (closes: (name: string) => boolean, until: (name: string) => boolean) => {
    for (let index = open.length - 1; index > 0; index -= 1) {
      const { name } = open[index]!;
      if (closes(name)) return void open.splice(index);
      if (until(name)) return;
    }
  };
  for (const [token, cdata, raw, closing, tag, attributes = ''] of source.matchAll(TOKEN)) {
    if (raw) continue;
    if (cdata !== undefined) open.at(-1)!.children.push(cdata);
    else if (!tag) {
      if (token === '<' || !token.startsWith('<')) open.at(-1)!.children.push(decodeEntities(token, ENTITIES));
    } else {
      const name = tag.toLowerCase();
      if (closing) {
        // 칸 안의 잘못 닫힌 태그가 표를 끝내지 않게 한다
        close((each) => each === name, (each) => !TABLE_PARTS.has(name) && (each === 'td' || each === 'th'));
        continue;
      }
      if (ENDS_PARAGRAPH.has(name)) close((each) => each === 'p', (each) => ['td', 'th', 'li', 'button', 'blockquote', 'div'].includes(each));
      const ends = ENDS[name];
      if (ends) close((each) => ends.closes.includes(each), (each) => ends.until.includes(each));
      const element: XmlElement = { name, attributes: {}, children: [] };
      for (const [, key, double, single, bare] of attributes.matchAll(ATTRIBUTE)) element.attributes[key!.toLowerCase()] ??= decodeEntities(double ?? single ?? bare ?? '', ENTITIES);
      open.at(-1)!.children.push(element);
      // `<div/>`는 웹에서는 여는 태그다. XHTML의 빈 문단만 닫힌 것으로 본다
      if (!VOID.has(name) && !/\/\s*$/.test(attributes)) open.push(element);
    }
  }
  return root;
}
