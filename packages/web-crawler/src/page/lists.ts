import { DOMParser } from 'linkedom';
import type { FoundPage } from '../core/types';

interface XmlNode {
  readonly localName: string;
  readonly textContent: string | null;
  readonly children: Iterable<XmlNode>;
  getAttribute(name: string): string | null;
  getElementsByTagName(name: string): Iterable<XmlNode>;
}
const childText = (node: XmlNode, ...names: string[]) => {
  for (const child of node.children) if (names.includes(child.localName.replace(/^.*:/, ''))) return child.textContent?.trim() || null;
  return null;
};
const toDate = (text: string | null) => {
  const time = text ? Date.parse(text) : NaN;
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

/** 사이트 지도(sitemap)나 새 글 목록(RSS, Atom)을 읽는다. maps는 다시 열어야 할 지도 */
export function readList(text: string): { pages: FoundPage[]; maps: string[] } {
  // 글로만 적은 지도도 있다
  if (!text.trimStart().startsWith('<')) return { pages: text.split(/\s+/).filter((line) => /^https?:\/\//.test(line)).map((url) => ({ url, updated: null })), maps: [] };
  const root = new DOMParser().parseFromString(text.trimStart(), 'text/xml') as unknown as XmlNode;
  const all = (name: string) => [...root.getElementsByTagName(name)];
  const pages: FoundPage[] = [];
  const add = (url: string | null | undefined, updated: string | null) => void (url && pages.push({ url, updated: toDate(updated) }));
  for (const node of all('url')) add(childText(node, 'loc'), childText(node, 'lastmod'));
  for (const node of all('item')) add(childText(node, 'link'), childText(node, 'pubDate', 'date'));
  for (const node of all('entry')) {
    const links = [...node.getElementsByTagName('link')];
    add((links.find((link) => (link.getAttribute('rel') ?? 'alternate') === 'alternate') ?? links[0])?.getAttribute('href'), childText(node, 'updated', 'published'));
  }
  return { pages, maps: all('sitemap').flatMap((node) => childText(node, 'loc') ?? []) };
}
