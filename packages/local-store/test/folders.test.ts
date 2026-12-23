import { ESLint } from 'eslint';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');

describe('local-store 폴더와 출구 규칙', () => {
  it('계약 입구 "."와 드라이버 입구 "./node"를 나눈다', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { exports: Record<string, string> };
    expect(pkg.exports).toEqual({ '.': './src/index.ts', './node': './src/node.ts' });
  });

  it('core와 "." 입구에서 드라이버와 Node 모듈을 막고 kysely는 허용한다', async () => {
    const eslint = new ESLint({ cwd: ROOT });
    const errorCount = async (file: string, code: string) => {
      const [result] = await eslint.lintText(code, { filePath: join(ROOT, file) });
      return result!.errorCount;
    };
    for (const file of ['src/core/errors.ts', 'src/index.ts']) {
      for (const source of ['better-sqlite3', 'conf', 'electron', 'node:fs']) {
        expect(await errorCount(file, `import x from '${source}';\nexport { x };\n`), `${file} → ${source}`).toBeGreaterThan(0);
      }
      expect(await errorCount(file, "import { sql } from 'kysely';\nexport { sql };\n"), `${file} → kysely`).toBe(0);
    }
    expect(await errorCount('src/core/errors.ts', "export * from '../adapter/openStore';\n")).toBeGreaterThan(0);
    expect(await errorCount('src/index.ts', "export * from './adapter/openStore';\n")).toBeGreaterThan(0);
  }, 30_000);
});
