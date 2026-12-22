// 한 벌만 설치되어야 하는 패키지가 두 벌 이상 깔렸는지 pnpm-lock.yaml에서 확인한다.
// ProseMirror가 두 벌이면 편집기 상태가 서로 다른 클래스로 갈라져 깨진다.
import { readFileSync } from 'node:fs';

/** 한 벌만 허용하는 패키지 이름 */
const SINGLE_COPY = [/^prosemirror-/];

const lock = readFileSync(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8');
// packages: 아래 "  이름@버전:" 줄. 이름이 @로 시작할 수 있다
const section = lock.split(/^packages:\s*$/m)[1]?.split(/^\S/m)[0] ?? '';
const versions = new Map();
for (const [, name, version] of section.matchAll(/^ {2}'?((?:@[^@/\s]+\/)?[^@\s']+)@([^:('\s]+)/gm)) {
  if (!SINGLE_COPY.some((pattern) => pattern.test(name))) continue;
  if (!versions.has(name)) versions.set(name, new Set());
  versions.get(name).add(version);
}

const duplicated = [...versions].filter(([, set]) => set.size > 1);
if (versions.size === 0) {
  console.error('한 벌 검사: pnpm-lock.yaml에서 대상 패키지를 찾지 못했습니다. 검사 스크립트를 확인하세요.');
  process.exit(1);
}
if (duplicated.length > 0) {
  for (const [name, set] of duplicated) console.error(`두 벌 이상: ${name} → ${[...set].join(', ')}`);
  process.exit(1);
}
console.log(`한 벌 검사 통과: ${[...versions].map(([name, set]) => `${name}@${[...set][0]}`).join(', ')}`);
