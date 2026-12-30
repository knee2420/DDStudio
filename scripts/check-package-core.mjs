// 패키지의 코어(src)는 앱을 모른다. import는 dependency-cruiser가 막고, 여기서는 그것이 못 보는 것을 본다.
// dev, 스토리북, test는 보지 않는다. 거기서는 앱의 것을 이어 붙여 보이는 편이 낫다.
import { globSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const { forbidden } = require('../.dependency-cruiser.cjs');
const problems = [];

// 규칙을 느슨하게 고쳐서 통과시키지 못하게, 규칙이 막아야 할 것을 막는지 본다
const rule = forbidden.find(({ name }) => name === 'packages-know-no-app-data');
const catches = (from, to) => rule?.severity === 'error' && new RegExp(rule.from.path).test(from) && !new RegExp(rule.from.pathNot).test(from) && new RegExp(rule.to.path).test(to);
if (!catches('packages/새것/src/core/a.ts', 'packages/contracts/src/index.ts')) problems.push('.dependency-cruiser.cjs: packages-know-no-app-data가 src에서 contracts를 가져오는 것을 막지 않습니다. 규칙을 되돌리세요');
if (catches('packages/새것/dev/App.tsx', 'packages/contracts/src/index.ts')) problems.push('.dependency-cruiser.cjs: packages-know-no-app-data가 dev까지 막습니다. 스토리북은 앱의 것을 써도 됩니다');

/** 코어의 코드에 있으면 안 되는 것. sample은 이 검사가 정말 잡는지 보는 본보기다 */
const RULES = [
  { what: "앱의 contracts를 가져옵니다. 타입을 패키지가 스스로 정하세요", pattern: /(from|import)\s*\(?\s*['"]contracts['"/]/, sample: "import type { Uri } from 'contracts';" },
  { what: '앱 이름이 있습니다. 밖에서 받으세요', pattern: /ddstudio/i, sample: "const APP = 'DDStudio';" },
  { what: '모델에게 건네는 부탁의 글이 있습니다. 앱이 넘기게 하세요', pattern: /['"`\n](너는 |당신은 |You are (a|an|the) )/, sample: "const PROMPT = '너는 글을 쓴다';" },
  { what: '이 앱에만 있는 말(볼트)이 있습니다. 앱이 이름을 넘기게 하세요', pattern: /볼트/, sample: "title: '볼트 소스'" },
  { what: '이 앱의 인용 표기(#cite-)가 있습니다. 문서에 적는 모양은 앱이 정합니다', pattern: /#cite-/, sample: 'const LINK = /#cite-/;' },
];
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
for (const { what, pattern, sample } of RULES) if (!pattern.test(withoutComments(sample))) problems.push(`scripts/check-package-core.mjs: 「${what}」 검사가 본보기를 잡지 못합니다. 되돌리세요`);
let count = 0;
for (const file of globSync('packages/*/src/**/*.{ts,tsx,js,mjs,css,json}', { cwd: root })) {
  const name = file.split(/[\\/]/)[1];
  if (name === 'contracts' || name === 'dev-book') continue;
  count += 1;
  const text = withoutComments(readFileSync(join(root, file), 'utf8'));
  for (const { what, pattern } of RULES) if (pattern.test(text)) problems.push(`${file}: ${what}`);
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`패키지 코어 검사 통과 (파일 ${count}개, 규칙 ${RULES.length}개, 예외 없음)`);
