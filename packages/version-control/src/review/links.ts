import { basename, dirname, normalizePath } from '../lib/paths';

function resolve(path: string): string {
  const parts: string[] = [];
  for (const part of normalizePath(path).split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
}

function isBroken(link: string, from: string, paths: ReadonlySet<string>, names: ReadonlySet<string>): boolean {
  if (link.startsWith('[[')) {
    const target = link.slice(2, -2).normalize('NFC');
    const found = [target, `${target}.md`];
    return target.includes('/') ? !found.some((path) => paths.has(resolve(path)) || [...paths].some((known) => known.endsWith(`/${path}`))) : !found.some((name) => names.has(name));
  }
  let href = link.split('#')[0]!;
  try {
    href = decodeURIComponent(href);
  } catch {
    // 잘못 적은 %는 글자 그대로 본다
  }
  return !paths.has(resolve(`${dirname(from)}/${href}`).normalize('NFC'));
}

/** 앞에서는 이어져 있었거나 없던 링크 중에 지금 끊어진 것 */
export function createLinkCheck(beforePaths: readonly string[], afterPaths: readonly string[]) {
  const side = (paths: readonly string[]) => ({ paths: new Set(paths.map((path) => path.normalize('NFC'))), names: new Set(paths.map((path) => basename(path).normalize('NFC'))) });
  const [old, now] = [side(beforePaths), side(afterPaths)];
  return (path: string, oldPath: string, before: readonly string[], after: readonly string[]): string[] => {
    const known = new Set(before);
    return after.filter((link) => isBroken(link, path, now.paths, now.names) && !(known.has(link) && isBroken(link, oldPath, old.paths, old.names)));
  };
}

export type LinkCheck = ReturnType<typeof createLinkCheck>;
