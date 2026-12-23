import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  canonicalPathKey,
  encodeUtf8,
  FileSystemError,
  isTempArtifactPath,
  matchGlob,
  normalizeWorkspacePath,
  sha256Hex,
} from '../src/index';

describe('filesystem pathGuard & sha256', () => {
  it('normalizes separators and blocks root escape', () => {
    expect(normalizeWorkspacePath('docs\\sub\\..\\spec.md')).toBe('docs/spec.md');
    expect(normalizeWorkspacePath('./a/b.txt')).toBe('a/b.txt');

    for (const bad of ['../secret.txt', 'docs/../../secret.txt', '/etc/passwd', 'C:\\Windows\\win.ini', '\\\\server\\share\\x']) {
      expect(() => normalizeWorkspacePath(bad)).toThrowError(FileSystemError);
    }
  });

  it('rejects Windows reserved names and illegal characters', () => {
    for (const invalid of ['CON', 'docs/NUL.md', 'com1.txt', 'bad<name>.md', 'trail.', 'space ']) {
      try {
        normalizeWorkspacePath(invalid);
        throw new Error(`Expected failure for ${invalid}`);
      } catch (err) {
        expect(err).toBeInstanceOf(FileSystemError);
        expect((err as FileSystemError).code).toBe('INVALID_NAME');
      }
    }
  });

  it('normalizes canonical keys, detects temp artifacts, and matches globs', () => {
    expect(canonicalPathKey('Docs/Spec.md', true)).toBe('docs/spec.md');
    expect(isTempArtifactPath('docs/spec.md.tmp-abc123')).toBe(true);
    expect(isTempArtifactPath('docs/spec.md')).toBe(false);
    expect(matchGlob('**/*.md', 'docs/spec.md')).toBe(true);
    expect(matchGlob('**/*.md', 'docs/spec.json')).toBe(false);
  });

  it('computes identical SHA-256 hex digest to node:crypto', () => {
    const sample = '안녕하세요 DDStudio 🚀';
    const bytes = encodeUtf8(sample);
    const expected = createHash('sha256').update(bytes).digest('hex');
    expect(sha256Hex(bytes)).toBe(expected);
  });
});
