/** 요소 하나. 이름의 앞 글자(`w:`)는 뗀다 */
export interface XmlElement {
  name: string;
  attributes: Record<string, string>;
  children: (XmlElement | string)[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
export const decodeEntities = (text: string, more: Readonly<Record<string, string>> = {}): string =>
  text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex?: string, decimal?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? more[name] ?? whole;
    const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
const local = (name: string) => name.slice(name.indexOf(':') + 1);

const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<(\/?)([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|[^<]+/g;

/** 사무용 파일 안의 XML을 읽는 데 넉넉한 만큼만 안다. 이름 공간과 DTD는 보지 않는다 */
export function parseXml(source: string): XmlElement {
  const root: XmlElement = { name: '', attributes: {}, children: [] };
  const open = [root];
  for (const [token, cdata, closing, name, attributes = '', alone] of source.matchAll(TOKEN)) {
    const parent = open.at(-1)!;
    if (cdata !== undefined) parent.children.push(cdata);
    else if (!name) {
      if (!token.startsWith('<')) parent.children.push(decodeEntities(token));
    } else if (closing) {
      if (open.length > 1) open.pop();
    } else {
      const element: XmlElement = { name: local(name), attributes: {}, children: [] };
      for (const [, key, double, single] of attributes.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) element.attributes[local(key!)] = decodeEntities(double ?? single ?? '');
      parent.children.push(element);
      if (!alone) open.push(element);
    }
  }
  return root;
}

export const elements = (element: XmlElement | undefined): XmlElement[] => (element?.children ?? []).filter((child): child is XmlElement => typeof child !== 'string');
export const child = (element: XmlElement | undefined, name: string): XmlElement | undefined => elements(element).find((each) => each.name === name);
/** 깊이를 가리지 않고 모두. 문서의 차례대로 */
export function findAll(element: XmlElement | undefined, name: string): XmlElement[] {
  return elements(element).flatMap((each) => (each.name === name ? [each, ...findAll(each, name)] : findAll(each, name)));
}
export const find = (element: XmlElement | undefined, name: string): XmlElement | undefined => findAll(element, name)[0];
export const textOf = (element: XmlElement | undefined): string => (element?.children ?? []).map((each) => (typeof each === 'string' ? each : textOf(each))).join('');
