import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  exports: Record<string, string>;
};

describe('filesystem folder & export rules', () => {
  it('separates browser-safe entry "." from "./node"', () => {
    expect(pkg.exports['.']).toBe('./src/index.ts');
    expect(pkg.exports['./node']).toBe('./src/node.ts');
    expect(existsSync(join(ROOT, 'src', 'index.ts'))).toBe(true);
    expect(existsSync(join(ROOT, 'src', 'node.ts'))).toBe(true);
  });

  it('has sandbox and core storybook pages matching outline plan', () => {
    const pages = readdirSync(join(ROOT, 'dev', 'pages')).filter((f) => f.endsWith('.page.tsx'));
    expect(pages).toContain('playground.page.tsx');
    expect(pages).toContain('contract.page.tsx');
    expect(pages).toContain('driver-parity.page.tsx');
    expect(pages).toContain('path-glob.page.tsx');
    expect(pages).toContain('atomic-conflict.page.tsx');
  });
});
