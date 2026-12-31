import type { Uri } from 'contracts';
import type { LinkKeys, LinkResolver } from 'search-index';
import { baseName, extensionOf, joinPath, parentOf, withoutExtension } from '../../base/common/path';
import { isMarkdown, isOutline } from './editorRegistry';

/** 확장자를 떼고 적는 문서 */
const isNote = (uri: Uri) => isMarkdown(uri) || isOutline(uri);
/** 링크와 목록에 보이는 이름 */
export const documentName = (uri: Uri): string => (isNote(uri) ? withoutExtension(baseName(uri)) : baseName(uri));

export interface DocumentLinkResolver extends LinkResolver {
  /** from이 null이면 맨 위의 문서에서 적은 것으로 본다 */
  resolve(target: string, from: Uri | null): Uri | null;
  /** 새로 적을 때. 같은 이름이 또 있으면 경로를 쓴다 */
  linkTo(uri: Uri): string;
}

/** 아래 규칙은 맨 끝 이름이 같은 파일만 잇는다. 문서의 확장자는 적어도 되고 빼도 되므로 모두 떼고 견준다 */
const nameKey = (path: string): string => {
  let name = baseName(path);
  while (isNote(name) && withoutExtension(name) !== name) name = withoutExtension(name);
  return name.toLowerCase();
};
export const linkKeys: LinkKeys = { ofTarget: (target) => nameKey(decode(target).toLowerCase()), ofPath: nameKey };

/** `[[문서]]`가 어느 파일인지. 화면과 본체가 이 규칙 하나를 쓴다 */
export function createLinkResolver(uris: readonly Uri[]): DocumentLinkResolver {
  const byName = new Map<string, Uri[]>();
  const add = (name: string, uri: Uri) => {
    const same = byName.get(name);
    if (same) same.push(uri);
    else byName.set(name, [uri]);
  };
  for (const uri of uris) {
    const name = baseName(uri).toLowerCase();
    add(name, uri);
    const short = documentName(uri).toLowerCase();
    if (short !== name) add(short, uri);
  }

  const resolve = (target: string, from: Uri | null): Uri | null => {
    const wanted = decode(target).toLowerCase();
    const named = byName.get(baseName(wanted));
    if (!named) return null;
    const folder = from === null ? '' : parentOf(from);
    const spelled = named.map((uri) => ({ uri, path: uri.toLowerCase() })).flatMap(({ uri, path }) => (isNote(uri) ? [{ uri, path }, { uri, path: withoutExtension(path) }] : [{ uri, path }]));
    for (const path of [normalize(joinPath(folder.toLowerCase(), wanted)), normalize(wanted)]) {
      const exact = spelled.find((each) => each.path === path);
      if (exact) return exact.uri;
    }
    // 경로의 끝만 적었다. 같은 폴더의 것, 다음은 얕은 곳의 것
    const tail = wanted.replace(/^\.?\/+/, '');
    const ends = spelled.filter(({ path }) => path === tail || path.endsWith(`/${tail}`)).map(({ uri }) => uri);
    return ends.sort((a, b) => Number(parentOf(b) === folder) - Number(parentOf(a) === folder) || a.split('/').length - b.split('/').length)[0] ?? null;
  };

  const isAlone = (uri: Uri) => (byName.get(documentName(uri).toLowerCase())?.filter((other) => documentName(other).toLowerCase() === documentName(uri).toLowerCase()).length ?? 0) <= 1;

  return {
    resolve,
    linkTo(uri) {
      return !isAlone(uri) ? (isNote(uri) ? withoutExtension(uri) : uri) : documentName(uri);
    },
    write(uri, from, was) {
      const old = decode(was.target);
      const short = isNote(uri) && extensionOf(old) !== extensionOf(was.path);
      const spell = (path: string) => (short ? withoutExtension(path) : path);
      const near = spell(relativePath(parentOf(from), uri));
      const relative = old.startsWith('./') && !near.startsWith('../') ? `./${near}` : near;
      const whole = spell(uri);
      const matches = (path: string) => [was.path.toLowerCase(), withoutExtension(was.path).toLowerCase()].includes(path);
      // 적던 모양을 따른다 : 이름만, 문서에서 본 경로, 맨 위에서 본 경로
      const isRelative = old.startsWith('.') || (!matches(normalize(old.toLowerCase())) && matches(normalize(joinPath(parentOf(was.from), old).toLowerCase())));
      const choices = [...(old.includes('/') || !isAlone(uri) ? [] : [spell(baseName(uri))]), ...(isRelative ? [relative, whole] : [whole, relative])];
      return choices.find((choice) => resolve(choice, from) === uri) ?? spell(uri);
    },
  };
}

function decode(target: string): string {
  try {
    return decodeURI(target.trim());
  } catch {
    // 퍼센트 글자를 그대로 쓴 이름이다
    return target.trim();
  }
}

function normalize(path: string): string {
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

function relativePath(folder: Uri, uri: Uri): string {
  const from = folder ? folder.split('/') : [];
  const to = uri.split('/');
  let same = 0;
  while (same < from.length && same < to.length - 1 && from[same] === to[same]) same += 1;
  return [...from.slice(same).map(() => '..'), ...to.slice(same)].join('/');
}
