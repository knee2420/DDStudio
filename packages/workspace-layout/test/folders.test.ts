import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  exports: Record<string, string>;
};

describe('workspace-layout folder & exports rules', () => {
  it('exposes "." (common) and "./react" (browser) entries matching headless+ui convention', () => {
    expect(pkg.exports['.']).toBe('./src/index.ts');
    expect(pkg.exports['./react']).toBe('./src/react.ts');
    expect(existsSync(join(ROOT, 'src', 'index.ts'))).toBe(true);
    expect(existsSync(join(ROOT, 'src', 'react.ts'))).toBe(true);
  });

  it('has storybook pages covering playground and individual components', () => {
    const pagesDir = join(ROOT, 'dev', 'pages');
    const pages = readdirSync(pagesDir).filter((f) => f.endsWith('.page.tsx'));
    expect(pages.length).toBeGreaterThanOrEqual(8);
    expect(pages).toContain('playground.page.tsx');
    expect(pages).toContain('workspace-shell.page.tsx');
    expect(pages).toContain('panel-registry.page.tsx');
    expect(pages).toContain('layout-serializer.page.tsx');
  });
});
