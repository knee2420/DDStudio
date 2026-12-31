import type { PageFile, SavedPageFiles } from './viewer';

/** 페이지에서 떼어 온 것. html 안의 `saved-file:번호`가 files의 차례다 */
export interface CopiedPage {
  html: string;
  files: { url: string; kind: 'style' | 'image' | 'media'; /** 페이지 안에 적혀 있던 스타일이면 그 글 */ text: string | null }[];
}
export type Download = (url: string) => Promise<{ url: string; type: string; bytes: Uint8Array }>;

/** 받아 둘 수 있는 종류와 확장자. 실행되는 것은 없다 */
const EXTENSIONS: Readonly<Record<string, string>> = {
  'text/css': 'css', 'text/plain': 'txt', 'text/csv': 'csv', 'text/markdown': 'md', 'application/json': 'json', 'application/pdf': 'pdf',
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'image/bmp': 'bmp',
  'font/woff2': 'woff2', 'font/woff': 'woff', 'font/ttf': 'ttf', 'font/otf': 'otf', 'application/font-woff': 'woff', 'application/font-woff2': 'woff2', 'application/x-font-ttf': 'ttf', 'application/vnd.ms-fontobject': 'eot',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/wav': 'wav', 'video/mp4': 'mp4', 'video/webm': 'webm',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/msword': 'doc', 'application/vnd.ms-excel': 'xls', 'application/vnd.ms-powerpoint': 'ppt', 'application/haansofthwp': 'hwp', 'application/x-hwp': 'hwp', 'application/vnd.hancom.hwp': 'hwp', 'application/vnd.hancom.hwpx': 'hwpx',
};
/** 서버가 종류를 뭉뚱그려 줄 때 이름으로 본다 */
const VAGUE = /^(application\/(octet-stream|x-download|force-download)|binary\/octet-stream|)$/;

/** 받아 둘 이름. 받지 않는 종류면 null */
export function fileNameOf(url: string, type: string): string | null {
  const mime = type.split(';')[0]!.trim().toLowerCase();
  const last = new URL(url).pathname.split('/').at(-1) ?? '';
  let raw = last;
  try {
    raw = decodeURIComponent(last);
  } catch {
    // 잘못 적힌 이름은 그대로 쓴다
  }
  const [, base = '', named = ''] = /^(.*?)(?:\.([a-z\d]{1,5}))?$/i.exec(raw) ?? [];
  const extension = EXTENSIONS[mime] ?? (VAGUE.test(mime) && Object.values(EXTENSIONS).includes(named.toLowerCase()) ? named.toLowerCase() : null);
  if (extension === null) return null;
  const clean = base.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${clean || 'file'}.${extension}`;
}

const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]*))\s*\)|@import\s+(?:"([^"]*)"|'([^']*)')/gi;

/** 그림과 스타일을 함께 받아, 인터넷 없이도 그 모습으로 열리는 묶음을 만든다. 받지 못한 것은 까닭과 함께 알린다 */
export async function bundlePage({ html, files }: CopiedPage, base: string, download: Download, { maxFiles = 200, maxBytes = 50_000_000 } = {}): Promise<Omit<SavedPageFiles, 'page'>> {
  const saved: PageFile[] = [];
  const failed: SavedPageFiles['failed'] = [];
  const known = new Map<string, Promise<string | null>>();
  let count = 0;
  let size = 0;
  const keep = (name: string, url: string, type: string, bytes: Uint8Array): string => {
    const path = `files/${String((count += 1)).padStart(3, '0')}-${name}`;
    size += bytes.byteLength;
    saved.push({ path, url, type, bytes });
    return path.slice('files/'.length);
  };
  /** 받아서 files 폴더 안의 이름을 준다 */
  const fetchOne = (url: string, depth: number): Promise<string | null> => {
    const found = known.get(url);
    if (found) return found;
    const work = (async () => {
      if (!/^https?:/i.test(url)) return null;
      if (known.size > maxFiles || size > maxBytes) return failed.push({ url, why: '한 번에 받을 수 있는 양을 넘었습니다' }), null;
      try {
        const got = await download(url);
        const name = fileNameOf(got.url, got.type);
        if (name === null) return failed.push({ url, why: `받아 두지 않는 종류입니다: ${got.type || '모름'}` }), null;
        if (size + got.bytes.byteLength > maxBytes) return failed.push({ url, why: '한 번에 받을 수 있는 양을 넘었습니다' }), null;
        const isStyle = name.endsWith('.css');
        const bytes = isStyle ? new TextEncoder().encode(await localize(new TextDecoder().decode(got.bytes), got.url, depth + 1)) : got.bytes;
        return keep(name, url, got.type, bytes);
      } catch (error) {
        failed.push({ url, why: error instanceof Error ? error.message : String(error) });
        return null;
      }
    })();
    known.set(url, work);
    return work;
  };
  async function localize(css: string, from: string, depth: number): Promise<string> {
    // 서로를 부르는 스타일이 끝없이 이어지지 않게 한다
    if (depth > 3) return css;
    const urls = [...new Set([...css.matchAll(CSS_URL)].map((match) => match.slice(1).find((each) => each !== undefined) ?? ''))].filter((each) => each !== '' && !/^(data|blob|#)/i.test(each));
    const names = new Map(await Promise.all(urls.map(async (each) => {
      const url = URL.parse(each, from)?.href;
      return [each, url ? ((await fetchOne(url.split('#')[0]!, depth)) ?? url) : each] as const;
    })));
    return css.replace(CSS_URL, (whole, ...parts: (string | undefined)[]) => {
      const each = parts.slice(0, 5).find((part) => part !== undefined) ?? '';
      const to = names.get(each);
      return to === undefined ? whole : /^@import/i.test(whole) ? `@import "${to}"` : `url("${to}")`;
    });
  }

  const names = await Promise.all(files.map(async ({ url, text }) => (text === null ? await fetchOne(url, 0) : keep('page.css', url || base, 'text/css', new TextEncoder().encode(await localize(text, base, 1))))));
  const linked = html.replace(/saved-file:(\d+)/g, (_, index: string) => {
    const name = names[Number(index)];
    return name ? `files/${name}` : (files[Number(index)]?.url ?? '').replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  });
  return { files: [{ path: 'index.html', url: base, type: 'text/html', bytes: new TextEncoder().encode(linked) }, ...saved.toSorted((a, b) => a.path.localeCompare(b.path))], failed };
}
