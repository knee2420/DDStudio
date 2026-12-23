/**
 * 브라우저·Node 공용 결정적 콘텐츠 해시 (FNV-1a 이중 시드 + 길이).
 * 외부/Node 전용 모듈(node:crypto) 없이 Content-Addressable 중복 제거를 수행한다.
 */
export function contentHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${input.length.toString(16)}`;
}

export function normalizeRelativePath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
}

export function dirnamePosix(path: string): string {
  const norm = normalizeRelativePath(path);
  const idx = norm.lastIndexOf('/');
  return idx < 0 ? '' : norm.slice(0, idx);
}
