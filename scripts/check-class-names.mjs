// 두 패키지가 같은 CSS 클래스 이름을 쓰면 앱에서 스타일이 섞인다. 스타일은 한번 불러오면 남으므로 열어 본 순서에 따라 깨진다.
import { globSync, readFileSync } from 'node:fs';

/** 앱에 함께 싣지 않아 이름이 같아도 되는 것. 같은 편집기를 다른 엔진으로 만든 두 벌이다 */
const NEVER_TOGETHER = [['editor-blocknote', 'editor-markdown']];

/** 선택자의 첫 덩어리에 나오는 클래스. `.내것 .dd-input`처럼 자기 안에서만 고치는 것은 섞이지 않는다 */
function leadingClasses(css) {
  const found = new Set();
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"]*"|'[^']*'/g, '""');
  for (const [, selectors] of plain.matchAll(/([^{};]+)\{/g)) {
    if (selectors.trim().startsWith('@')) continue;
    for (const selector of splitTopLevel(selectors)) {
      const [first] = selector.trim().split(/(?<!,)[\s>+~]+(?![^(]*\))/);
      for (const [, name] of first.matchAll(/\.([a-zA-Z][\w-]*)/g)) found.add(name);
    }
  }
  return found;
}

function splitTopLevel(text) {
  const parts = [''];
  let depth = 0;
  for (const char of text) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) parts.push('');
    else parts[parts.length - 1] += char;
  }
  return parts;
}

const owners = new Map();
for (const file of globSync('packages/*/src/**/*.css')) {
  const owner = file.split(/[\\/]/)[1];
  for (const name of leadingClasses(readFileSync(file, 'utf8'))) owners.set(name, (owners.get(name) ?? new Map()).set(owner, file));
}

const mayShare = (a, b) => NEVER_TOGETHER.some((pair) => pair.includes(a) && pair.includes(b));
const clashes = [...owners].filter(([, files]) => [...files.keys()].some((a, index, all) => all.slice(index + 1).some((b) => !mayShare(a, b))));
if (clashes.length > 0) {
  console.error('여러 패키지가 같은 클래스 이름을 씁니다. 한쪽의 이름을 바꾸세요.');
  for (const [name, files] of clashes) console.error(`  .${name}\n${[...files.values()].map((file) => `    ${file}`).join('\n')}`);
  process.exit(1);
}
console.log(`✔ 클래스 이름 ${owners.size}개가 패키지끼리 겹치지 않습니다`);
