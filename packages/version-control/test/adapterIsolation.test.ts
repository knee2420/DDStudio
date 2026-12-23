import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const CORE_DIR = join(ROOT, 'src', 'core');
const FORBIDDEN_IMPORTS = /\bfrom\s+['"](diff|node-diff3|microdiff|node:|react|design-kit|lucide-react)/;

describe('version-control engine boundary rules', () => {
  const coreFiles = readdirSync(CORE_DIR).filter((f) => f.endsWith('.ts'));

  it('has core modules separated from adapters', () => {
    expect(coreFiles.length).toBeGreaterThanOrEqual(4);
  });

  for (const file of coreFiles) {
    it(`src/core/${file} does not import external diff/UI/Node modules`, () => {
      const code = readFileSync(join(CORE_DIR, file), 'utf8');
      expect(code).not.toMatch(FORBIDDEN_IMPORTS);
    });
  }
});
