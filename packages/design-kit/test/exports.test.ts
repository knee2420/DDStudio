import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  exports: Record<string, string>;
};

const corePieces = Object.keys(import.meta.glob('../src/core/*/*/index.ts'))
  .map((path) => path.match(/core\/([^/]+\/[^/]+)\/index\.ts$/)![1])
  .sort();

const storyFiles = Object.keys(import.meta.glob('../dev/stories/*.story.tsx'))
  .map((path) => path.match(/stories\/([^/]+)\.story\.tsx$/)![1])
  .sort();

describe('kit 구역별 출구 및 Design Book 규약', () => {
  test('Facade(".") 출구를 두지 않는다 (필요한 조각만 가져온다)', () => {
    expect(pkg.exports['.']).toBeUndefined();
  });

  test('모든 core/<구역>/<조각>이 package.json exports에 등록되어 있다', () => {
    const exported = Object.keys(pkg.exports)
      .filter((key) => key.startsWith('./core/'))
      .map((key) => key.replace('./core/', ''))
      .sort();
    expect(exported).toEqual(corePieces);
  });

  test('tokens(base/document), presets(3종), prose가 모두 출구로 열려 있다', () => {
    expect(pkg.exports['./tokens/base.css']).toBe('./src/tokens/base.css');
    expect(pkg.exports['./tokens/document.css']).toBe('./src/tokens/document.css');
    expect(pkg.exports['./presets/default.css']).toBe('./src/presets/default.css');
    expect(pkg.exports['./presets/editorial.css']).toBe('./src/presets/editorial.css');
    expect(pkg.exports['./presets/compact.css']).toBe('./src/presets/compact.css');
    expect(pkg.exports['./prose.css']).toBe('./src/prose/prose.css');
  });

  test('모든 core 조각마다 core-<조각>.story.tsx가 있고, tokens/prose 인자 스토리도 있다', () => {
    for (const full of corePieces) {
      const piece = full.split('/')[1];
      expect(storyFiles).toContain(`core-${piece}`);
    }
    expect(storyFiles).toContain('tokens-base');
    expect(storyFiles).toContain('tokens-document');
    expect(storyFiles.filter((name) => name.startsWith('prose-')).length).toBeGreaterThanOrEqual(7);
  });
});
