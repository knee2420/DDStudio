// 단추·입력·선택 목록·탭·접는 칸·막대를 직접 그리지 않고 design-kit의 부품을 쓰는지 본다.
// 직접 그리면 키보드로 쓰는 법, 초점 표시, 테마가 화면마다 달라진다.
import { globSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const ts = createRequire(join(root, 'packages', 'design-kit', 'package.json'))('typescript');

const TAGS = {
  button: 'Button · IconButton(그림만) · Pressable(목록의 줄, 글자 링크)',
  input: 'Input · Checkbox · RadioGroup',
  textarea: 'Textarea',
  select: 'OptionSelect · Select',
  details: 'Disclosure',
  dialog: 'Dialog · AlertDialog',
};
const ROLES = { tablist: 'Tabs', tab: 'Tabs', toolbar: 'Toolbar', switch: 'Switch', slider: 'Slider', radiogroup: 'RadioGroup', radio: 'RadioGroup', checkbox: 'Checkbox' };

/** 소스 하나에서 직접 그린 부품을 찾는다 */
export function findOwnElements(source, file = 'a.tsx') {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText();
      const attributes = new Map(node.attributes.properties.filter(ts.isJsxAttribute).map((one) => [one.name.getText(), one.initializer && ts.isStringLiteral(one.initializer) ? one.initializer.text : null]));
      const line = tree.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      // 파일을 고르는 창은 브라우저의 것이라 숨긴 input으로만 열 수 있다
      const isFilePicker = tag === 'input' && attributes.get('type') === 'file';
      const role = attributes.get('role');
      if (Object.hasOwn(TAGS, tag) && !isFilePicker) found.push({ line, what: `<${tag}>`, use: TAGS[tag] });
      else if (/^[a-z]/.test(tag) && role && Object.hasOwn(ROLES, role)) found.push({ line, what: `role="${role}"`, use: ROLES[role] });
      // 초점을 받는 구분선은 폭 조절선이다
      else if (/^[a-z]/.test(tag) && role === 'separator' && attributes.has('tabIndex')) found.push({ line, what: '폭 조절선', use: 'ResizeHandle' });
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = globSync(['apps/*/src/**/*.tsx', 'packages/*/src/**/*.tsx'], { cwd: root })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => !file.startsWith('packages/design-kit/') && !file.includes('/test/'));
  const problems = files.flatMap((file) => findOwnElements(readFileSync(join(root, file), 'utf8'), file).map(({ line, what, use }) => `- ${file}:${line} ${what} → ${use}`));
  if (problems.length > 0) {
    console.error(`design-kit의 부품을 쓰지 않은 곳이 있습니다:\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log(`화면 부품 검사 통과 (${files.length}개 파일)`);
}
