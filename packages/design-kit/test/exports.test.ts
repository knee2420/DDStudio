import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  exports: Record<string, string>;
};

describe('design-kit individual exports', () => {
  const tsExports = Object.entries(pkg.exports).filter(([, target]) => !target.endsWith('.css'));

  for (const [subpath, target] of tsExports) {
    it(`resolves ${subpath}`, async () => {
      const mod = (await import(join(ROOT, target))) as Record<string, unknown>;
      expect(Object.keys(mod).length, `Empty export for ${subpath}`).toBeGreaterThan(0);
    });
  }
});
