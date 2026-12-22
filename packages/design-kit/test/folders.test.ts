import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  exports: Record<string, string>;
};

function listCorePieces(): Array<{ zone: string; piece: string }> {
  const coreRoot = join(ROOT, 'src', 'core');
  const zones = readdirSync(coreRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
  const out: Array<{ zone: string; piece: string }> = [];
  for (const z of zones) {
    const pieces = readdirSync(join(coreRoot, z.name), { withFileTypes: true }).filter((d) => d.isDirectory());
    for (const p of pieces) {
      out.push({ zone: z.name, piece: p.name });
    }
  }
  return out;
}

describe('design-kit folder & kit rules', () => {
  const pieces = listCorePieces();

  it('has core pieces organized by zone', () => {
    expect(pieces.length).toBeGreaterThanOrEqual(35);
  });

  it('forbids root "." Facade export (kit rule)', () => {
    expect(Object.keys(pkg.exports)).not.toContain('.');
  });

  for (const { zone, piece } of pieces) {
    const exportKey = `./core/${zone}/${piece}`;
    const pieceDir = join(ROOT, 'src', 'core', zone, piece);
    const storyFile = join(ROOT, 'dev', 'stories', zone, `${piece}.story.tsx`);

    it(`${exportKey} has index.ts, package export, and story`, () => {
      expect(existsSync(join(pieceDir, 'index.ts'))).toBe(true);
      expect(pkg.exports[exportKey]).toBe(`./src/core/${zone}/${piece}/index.ts`);
      expect(existsSync(storyFile)).toBe(true);
    });
  }
});
