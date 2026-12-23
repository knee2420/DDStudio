import { FileSystemError } from './errors';

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const WINDOWS_FORBIDDEN_CHARS = /[<>:"|?*\x00-\x1f]/;

export function normalizeWorkspacePath(rawPath: string, options: { allowEmpty?: boolean } = {}): string {
  if (typeof rawPath !== 'string' || rawPath.includes('\0')) {
    throw new FileSystemError('INVALID_NAME', '유효하지 않은 경로입니다.', { path: String(rawPath) });
  }

  const unified = rawPath.replace(/\\/g, '/');
  if (/^[a-zA-Z]:/.test(unified) || unified.startsWith('//') || unified.startsWith('/')) {
    throw new FileSystemError('OUT_OF_WORKSPACE', `절대 경로나 루트 외부 경로는 허용되지 않습니다: ${rawPath}`, {
      path: rawPath,
    });
  }

  const rawSegments = unified.split('/');
  const resolved: string[] = [];

  for (const seg of rawSegments) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (resolved.length === 0) {
        throw new FileSystemError('OUT_OF_WORKSPACE', `워크스페이스 루트 이탈이 차단되었습니다: ${rawPath}`, {
          path: rawPath,
        });
      }
      resolved.pop();
      continue;
    }
    validateSegment(seg, rawPath);
    resolved.push(seg);
  }

  const normalized = resolved.join('/');
  if (!normalized && !options.allowEmpty) {
    throw new FileSystemError('INVALID_NAME', '빈 파일 경로는 허용되지 않습니다.', { path: rawPath });
  }
  return normalized;
}

function validateSegment(seg: string, fullPath: string): void {
  if (WINDOWS_FORBIDDEN_CHARS.test(seg)) {
    throw new FileSystemError('INVALID_NAME', `허용되지 않는 문자가 포함되어 있습니다: ${seg}`, { path: fullPath });
  }
  if (seg.endsWith('.') || seg.endsWith(' ')) {
    throw new FileSystemError('INVALID_NAME', `이름 끝의 마침표나 공백은 허용되지 않습니다: ${seg}`, { path: fullPath });
  }
  if (WINDOWS_RESERVED.test(seg)) {
    throw new FileSystemError('INVALID_NAME', `시스템 예약어 파일명은 사용할 수 없습니다: ${seg}`, { path: fullPath });
  }
}

export function canonicalPathKey(normalizedPath: string, caseInsensitive = true): string {
  return caseInsensitive ? normalizedPath.toLowerCase() : normalizedPath;
}

export function parentDir(normalizedPath: string): string {
  const idx = normalizedPath.lastIndexOf('/');
  return idx === -1 ? '' : normalizedPath.slice(0, idx);
}

export function baseName(normalizedPath: string): string {
  const idx = normalizedPath.lastIndexOf('/');
  return idx === -1 ? normalizedPath : normalizedPath.slice(idx + 1);
}

export function isTempArtifactPath(normalizedPath: string): boolean {
  const name = baseName(normalizedPath);
  return (
    /\.tmp-[a-z0-9]+$/i.test(name) ||
    /^\.~/.test(name) ||
    /\.swp$/i.test(name) ||
    /^~\$/.test(name) ||
    name.includes('.tmp.')
  );
}

export function matchGlob(pattern: string, relPath: string): boolean {
  const escaped = pattern
    .replace(/\\/g, '/')
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '::GLOBSTAR::')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/::GLOBSTAR::\//g, '(?:.*/)?')
    .replace(/::GLOBSTAR::/g, '.*');
  return new RegExp(`^${escaped}$`).test(relPath);
}
