// just-demo의 화면과 조작이 우리 앱에 어디까지 들어왔는지. 「됨」이면 그것을 확인하는 시험이 실제로 있어야 한다
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const mockup = resolve(root, '../just-demo');
const STATUSES = { done: '됨', different: '다르게 함', skipped: '안 함', todo: '아직', unchecked: '확인 전' };
const items = JSON.parse(readFileSync(join(root, 'docs/ui-parity.json'), 'utf8'));
const problems = [];
const seen = new Set();
const texts = new Map();
/** `e2e/<파일>#시험 이름의 일부` 또는 `<패키지>#시험 이름의 일부` */
function hasTest(reference) {
  const [place, name] = reference.split('#');
  if (!texts.has(place)) {
    const files = place.startsWith('e2e/') ? [`apps/desktop/test/${place}.test.ts`] : globSync(`packages/${place}/{src,test}/**/*.test.{ts,tsx}`, { cwd: root, exclude: (path) => path.includes('node_modules') });
    texts.set(place, files.filter((file) => existsSync(join(root, file))).map((file) => readFileSync(join(root, file), 'utf8')).join('\n'));
  }
  return Boolean(name) && texts.get(place).includes(name);
}
/** 목업의 첫 파일에서 불러와 실제로 쓰는 파일들. 남아 있기만 한 옛 파일을 보고 만들지 않으려는 것이다 */
function findUsed() {
  const src = join(mockup, 'apps/mockup/src');
  const code = new Map(globSync('**/*.{ts,tsx}', { cwd: src }).map((file) => [resolve(src, file), readFileSync(join(src, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '')]));
  const entry = join(src, 'main.tsx');
  const used = new Set([entry]);
  for (const file of used) {
    const text = code.get(file);
    for (const [whole, type, names = '', from, lazy] of text.matchAll(/import\s+(type\s+)?([\s\S]*?)\s*from\s*["'](\.[^"']+)["']|import\(["'](\.[^"']+)["']\)/g)) {
      const base = resolve(dirname(file), (from ?? lazy).replace(/\.(js|tsx?)$/, ''));
      const found = [`${base}.tsx`, `${base}.ts`, join(base, 'index.ts'), join(base, 'index.tsx')].find((path) => code.has(path));
      const rest = text.replace(whole, '');
      if (found && !type && (lazy || names.match(/[\w$]+/g)?.some((name) => new RegExp(`\\b${name.replaceAll('$', '\\$')}\\b`).test(rest)))) used.add(found);
    }
  }
  return used;
}
const used = existsSync(mockup) ? [...findUsed()] : null;
/** 원본은 목업 화면 파일의 이름(앞의 서비스 이름은 뺀 것)이거나, 폴더까지 적은 문서다 */
const isShown = (source) => (source.includes('/') ? existsSync(join(mockup, source)) : used.some((file) => file.endsWith(source)));
for (const { id, source, status, test, note } of items) {
  if (seen.has(id)) problems.push(`${id}: 번호가 겹칩니다`);
  seen.add(id);
  if (!(status in STATUSES)) problems.push(`${id}: 모르는 상태입니다 (${status})`);
  if (used && !isShown(source)) problems.push(`${id}: 목업의 화면에 나오지 않는 파일입니다 (${source})`);
  if (status === 'done' && !(test && hasTest(test))) problems.push(`${id}: 「됨」인데 시험이 없습니다 (${test})`);
  if ((status === 'different' || status === 'skipped') && !note) problems.push(`${id}: 까닭을 적으세요`);
}
const areas = Map.groupBy(items, ({ area }) => area);
for (const [area, own] of areas) console.log(`${area}: ${Object.entries(STATUSES).flatMap(([key, label]) => { const count = own.filter(({ status }) => status === key).length; return count ? [`${label} ${count}`] : []; }).join(' · ')}`);
if (problems.length > 0) {
  console.error(`\n${problems.join('\n')}`);
  process.exit(1);
}
