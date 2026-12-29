import { strFromU8, unzipSync } from 'fflate';
import { ParseError } from '../contract/types';
import { find, findAll, parseXml, textOf, type XmlElement } from './xml';

const MOST_BYTES = 200 * 1024 * 1024;
/** 암호가 걸린 오피스 파일은 zip이 아니라 옛 상자(CFB)에 담긴다 */
const CFB = [0xd0, 0xcf, 0x11, 0xe0];
const IMAGE_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
};

/** 글이 든 파일만 푼다. 그림은 풀지 않는다 */
export class Archive {
  private readonly files: Record<string, Uint8Array>;

  constructor(bytes: Uint8Array) {
    this.files = unzip(bytes, (path) => /\.(?:xml|rels|opf|ncx|x?html?|hpf)$|^mimetype$/i.test(path));
  }

  get names(): string[] {
    return Object.keys(this.files);
  }
  xml(name: string): XmlElement | undefined {
    const bytes = this.files[name];
    return bytes && parseXml(strFromU8(bytes));
  }
  /** 꼭 있어야 하는 것 */
  need(name: string): XmlElement {
    const found = this.xml(name);
    if (!found) throw new ParseError('broken', `파일 안에 있어야 할 것이 없습니다: ${name}`);
    return found;
  }
  /** `word/document.xml`이 가리키는 다른 파일과 주소 */
  links(name: string): Map<string, string> {
    const cut = name.lastIndexOf('/') + 1;
    const folder = name.slice(0, cut);
    return new Map(
      findAll(this.xml(`${folder}_rels/${name.slice(cut)}.rels`), 'Relationship').map(({ attributes: { Id = '', Target = '', TargetMode } }) => [Id, TargetMode === 'External' ? Target : resolvePath(folder, Target)]),
    );
  }
  /** 오피스 파일의 제목과 글쓴이 */
  properties(): { title: string | null; author: string | null } {
    const core = this.xml('docProps/core.xml');
    return { title: textOf(find(core, 'title')).trim() || null, author: textOf(find(core, 'creator')).trim() || null };
  }
}

export function resolvePath(folder: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts: string[] = [];
  for (const part of `${folder}${target}`.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
}

/** 문서 안의 그림. 화면에 보일 수 있는 형식만 */
export function readImages(bytes: Uint8Array, wanted: (path: string) => boolean): { path: string; name: string; mimeType: string; bytes: Uint8Array }[] {
  const mimeOf = (path: string) => IMAGE_TYPES[/\.([^./\\]+)$/.exec(path)?.[1]?.toLowerCase() ?? ''];
  const files = unzip(bytes, (path) => mimeOf(path) !== undefined && wanted(path));
  return Object.entries(files).flatMap(([path, data]) => (data.byteLength > 0 ? [{ path, name: path.slice(path.lastIndexOf('/') + 1), mimeType: mimeOf(path)!, bytes: data }] : []));
}

function unzip(bytes: Uint8Array, wanted: (path: string) => boolean): Record<string, Uint8Array> {
  if (CFB.every((byte, index) => bytes[index] === byte)) throw new ParseError('locked', '암호가 걸렸거나 옛 형식의 파일입니다');
  let total = 0;
  try {
    return unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        if (!wanted(name)) return false;
        total += originalSize;
        if (total > MOST_BYTES) throw new ParseError('too_large', '풀면 너무 큰 파일입니다');
        return true;
      },
    });
  } catch (error) {
    if (error instanceof ParseError) throw error;
    throw new ParseError('broken', '파일이 깨졌습니다', { cause: error });
  }
}
