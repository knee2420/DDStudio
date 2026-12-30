// packages/harness-packs/blocknote-markdown/tools.json을 BlockNote Markdown 에이전트 도구의 정본(카탈로그)으로 삼아
// 앱에 등록된 document.* 도구 · editorRegistry operations · 별칭 · 규칙/스킬 문서와의 정합성을 검증한다.
import { globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const packDir = join(root, 'packages', 'harness-packs', 'blocknote-markdown');
const toolsPath = join(packDir, 'tools.json');
const aliasesPath = join(packDir, 'tools.aliases.json');
const editorRegistryPath = join(root, 'apps', 'desktop', 'src', 'editor', 'common', 'editorRegistry.ts');

/** document.* 네임스페이스 중 BlockNote Markdown이 아닌 전용 도구 (Outline 전용 등) */
const NON_MARKDOWN_DOCUMENT_TOOLS = new Set(['document.applyNodes']);

const problems = [];

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function extractBalancedBraces(source, openBraceIndex) {
  let depth = 0;
  let quote = null;
  for (let i = openBraceIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(openBraceIndex, i + 1);
    }
  }
  return null;
}

/** apps/desktop/src/** 안의 registerAgentTool({ id: 'document.*' }) 수집 */
function scanRegisteredDocumentTools() {
  const found = new Map();
  const files = globSync('apps/desktop/src/**/*.ts', { cwd: root });
  for (const rel of files) {
    const raw = readFileSync(join(root, rel), 'utf8');
    if (!raw.includes('registerAgentTool')) continue;
    const clean = stripComments(raw);
    const re = /\bregisterAgentTool\s*\(\s*\{/g;
    let match;
    while ((match = re.exec(clean)) !== null) {
      const block = extractBalancedBraces(clean, match.index + match[0].length - 1);
      if (!block) continue;
      const idMatch = block.match(/\bid\s*:\s*['"]([^'"]+)['"]/);
      if (!idMatch) continue;
      const id = idMatch[1];
      if (!id.startsWith('document.') || NON_MARKDOWN_DOCUMENT_TOOLS.has(id)) continue;
      if (found.has(id)) {
        problems.push(`${rel}: '${id}' 도구가 중복 등록되었습니다 (기존: ${found.get(id)})`);
        continue;
      }
      found.set(id, rel.replace(/\\/g, '/'));
    }
  }
  return found;
}

/** editorRegistry.ts의 id: 'document' operations 배열 추출 */
function readDocumentOperations() {
  const clean = stripComments(readFileSync(editorRegistryPath, 'utf8'));
  const re = /editorRegistry\.register\s*\(\s*\{/g;
  let match;
  while ((match = re.exec(clean)) !== null) {
    const block = extractBalancedBraces(clean, match.index + match[0].length - 1);
    if (!block || !/\bid\s*:\s*['"]document['"]/.test(block)) continue;
    const opsMatch = block.match(/\boperations\s*:\s*\[([^\]]*)\]/);
    if (!opsMatch) return null;
    return [...opsMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
  }
  return null;
}

// 1. 정본 tools.json 로드 및 필수 필드 검증
const specList = JSON.parse(readFileSync(toolsPath, 'utf8'));
const specMap = new Map();
for (const spec of specList) {
  if (!spec?.name || !spec?.title || !spec?.description) {
    problems.push(`packages/harness-packs/blocknote-markdown/tools.json: name·title·description 중 비어 있는 항목이 있습니다 (${spec?.name ?? 'unknown'})`);
    continue;
  }
  if (specMap.has(spec.name)) {
    problems.push(`packages/harness-packs/blocknote-markdown/tools.json: '${spec.name}' 도구가 중복 선언되었습니다`);
    continue;
  }
  specMap.set(spec.name, spec);
}

// 2. 앱 코드(registerAgentTool) ↔ 정본(tools.json) 도구 목록 1:1 일치 검사
const registered = scanRegisteredDocumentTools();

for (const [id, file] of registered) {
  if (!specMap.has(id)) {
    problems.push(`${file}: '${id}' 도구가 정본(packages/harness-packs/blocknote-markdown/tools.json)에 등록되어 있지 않습니다`);
  }
}
for (const name of specMap.keys()) {
  if (!registered.has(name)) {
    problems.push(`packages/harness-packs/blocknote-markdown/tools.json: '${name}' 도구가 앱(apps/desktop/src)에 registerAgentTool로 등록되어 있지 않습니다`);
  }
}

// 3. document.applyBlocks operations ↔ editorRegistry.ts 일치 검사
const applyBlocksSpec = specMap.get('document.applyBlocks');
const registryOps = readDocumentOperations();
if (!applyBlocksSpec || !Array.isArray(applyBlocksSpec.operations)) {
  problems.push("packages/harness-packs/blocknote-markdown/tools.json: 'document.applyBlocks'에 operations 배열이 없습니다");
} else if (!registryOps) {
  problems.push("apps/desktop/src/editor/common/editorRegistry.ts: id: 'document'의 operations 배열을 찾지 못했습니다");
} else {
  const specOps = [...applyBlocksSpec.operations].sort();
  const codeOps = [...registryOps].sort();
  if (specOps.join(',') !== codeOps.join(',')) {
    problems.push(`apps/desktop/src/editor/common/editorRegistry.ts: document operations([${codeOps.join(', ')}])가 정본 tools.json([${specOps.join(', ')}])과 다릅니다`);
  }
}

// 4. tools.aliases.json 대상 및 규칙/스킬 문서 내 도구 이름 검증
const aliases = JSON.parse(readFileSync(aliasesPath, 'utf8'));
for (const [alias, entry] of Object.entries(aliases)) {
  if (!entry?.target || !specMap.has(entry.target)) {
    problems.push(`packages/harness-packs/blocknote-markdown/tools.aliases.json: 별칭 '${alias}'의 대상 '${entry?.target}'이 정본 tools.json에 없습니다`);
  }
}

const docFiles = globSync('packages/harness-packs/blocknote-markdown/{rules,skills}/**/*.md', { cwd: root });
for (const rel of docFiles) {
  const text = readFileSync(join(root, rel), 'utf8');
  for (const match of text.matchAll(/`((?:document|markdown)\.[A-Za-z0-9_]+)`/g)) {
    const toolName = match[1];
    if (!specMap.has(toolName)) {
      problems.push(`${rel.replace(/\\/g, '/')}: 정본 tools.json에 없는 도구 '${toolName}'을(를) 언급했습니다`);
    }
  }
}

if (problems.length > 0) {
  console.error('BlockNote Markdown 에이전트 도구 정본 검사 실패:\n' + problems.map((p) => `- ${p}`).join('\n'));
  process.exit(1);
}

console.log(`에이전트 도구 정본 검사 통과 (blocknote-markdown 도구 ${specMap.size}개, operations ${registryOps.length}개, 문서 ${docFiles.length}개)`);
