import { describe, expect, onTestFinished, test } from 'vitest';
import { guideMarkers } from '../../dev/guide';
import sample from '../../dev/sample.md?raw';
import { contribExtensions, createEditor, getMarkers, parseMarkdown, serializeMarkdown } from '../../src/index';

const roundtrips = import.meta.glob<string>(
  ['./*/roundtrip.md', '../features/*/roundtrip.md', '../../src/contrib/*/test/*/roundtrip.md'],
  { query: '?raw', import: 'default', eager: true },
);

// contrib를 editor.all.ts에 추가하면 그 contrib도 여기서 함께 검사된다.
const extensions = contribExtensions();

describe('contribExtensions: 모두 함께 켠다', () => {
  test('서로 이름이 겹치지 않는다. 겹치면 BlockNote가 하나를 버린다', () => {
    for (const key of ['blocks', 'inlineContents', 'styles'] as const) {
      const names = extensions.flatMap((contribution) => Object.keys(contribution[key] ?? {}));
      expect(names).toEqual([...new Set(names)]);
    }
    const names = createEditor({ markdown: '', extensions })._tiptapEditor.extensionManager.extensions.map(({ name }) => name);
    expect(names).toEqual([...new Set(names)]);
  });

  test('체험 페이지의 문서는 모든 노드와 서식을 담고 있고, 읽고 다시 써도 같다', () => {
    expect(serializeMarkdown(parseMarkdown(sample, extensions), extensions)).toBe(sample);

    const editor = createEditor({ markdown: sample, extensions });
    const used = new Set<string>();
    editor.state.doc.descendants((node) => {
      used.add(node.type.name);
      node.marks.forEach((mark) => used.add(mark.type.name));
    });
    // 문서에 담을 수 없는 것: 문서 자신, 역슬래시 기억, 저장되지 않는 서식 제안, 링크로 저장하는 파일
    const unseen = ['doc', 'escape', 'modification', 'file'];
    const { nodes, marks } = editor.pmSchema;
    const missing = [...Object.keys(nodes), ...Object.keys(marks)].filter((name) => !used.has(name) && !unseen.includes(name));
    expect(missing).toEqual([]);
    editor.destroy();
  });

  test.each(Object.entries(roundtrips))('읽고 다시 쓰면 원본과 같다: %s', (_path, markdown) => {
    expect(serializeMarkdown(parseMarkdown(markdown, extensions), extensions)).toBe(markdown);
  });
});

test('에디터 체험의 설명은 모두 샘플 문서에서 자리를 찾는다', () => {
  const editor = createEditor({ markdown: sample, extensions: contribExtensions() });
  onTestFinished(() => editor.destroy());
  const failed = guideMarkers(editor).filter((marker) => !editor.commands.addMarker(marker));
  expect(failed.map(({ title }) => title)).toEqual([]);
  // 글로 가리키는 설명은 문서의 순서대로 번호가 붙는다
  const numbers = getMarkers(editor).map(({ number }) => number);
  expect(numbers).toEqual(numbers.toSorted((one, other) => one - other));
});
