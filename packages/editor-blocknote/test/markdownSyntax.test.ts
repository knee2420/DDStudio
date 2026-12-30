import { defaultInlineContentSpecs, defaultStyleSpecs } from '@blocknote/core';
import { describe, expect, test } from 'vitest';
import { contribExtensions, createEditor, markdownSyntax, type DocumentEditor } from '../src/index';

/** 원문을 그대로 두는 데만 쓰는 것. 문법이 아니다 */
const INTERNAL = ['rawBlock', 'rawInline', 'escape'];
/** 파일에 적혀 있던 모양을 기억하는 속성. 사람과 에이전트가 정하는 값이 아니다 */
const SHAPE = ['short', 'embed', 'open', 'close'];

const open = (markdown: string) => createEditor({ markdown: `${markdown}\n`, extensions: contribExtensions() });
const written = (editor: DocumentEditor) => editor.getMarkdown().trimEnd();
const { blockSchema, inlineContentSchema, styleSchema } = open('').schema;

type Found = { type: string; props: Record<string, unknown> };
/** 문서에 든 블록과 문장 안의 것, 서식 */
function findAll(editor: DocumentEditor): Found[] {
  const inside = (content: unknown): Found[] =>
    Array.isArray(content) ? content.flatMap((item) => [{ type: item.type, props: item.props ?? {} }, ...Object.keys(item.styles ?? {}).map((type) => ({ type, props: {} })), ...inside(item.content)]) : [];
  const walk = (blocks: any[]): Found[] => blocks.flatMap((block) => [{ type: block.type, props: block.props }, ...inside(block.content), ...walk(block.children)]);
  return walk(editor.document);
}

/** 다시 읽어서는 알 수 없는 블록(파일)은, 속성을 하나씩 바꿔 적어 보고 표기가 그대로인 것을 찾는다 */
function lostOnSave(type: string, example: string): string[] {
  const editor = open('');
  const [, label, url] = /^\[(.+)\]\((.+)\)$/.exec(example)!;
  const write = (props: Record<string, unknown>) => {
    editor.replaceBlocks(editor.document, [{ type, props: { name: label, url, ...props } } as never]);
    return written(editor);
  };
  expect(write({})).toBe(example);
  return Object.keys((blockSchema as Record<string, any>)[type].propSchema).filter((key) => write({ [key]: 'red' }) === example).toSorted();
}

describe('저장 표기의 약속', () => {
  test('이름이 겹치지 않는다', () => {
    const names = markdownSyntax.map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
  });

  // BlockNote가 주는 블록에도 저장되지 않는 버튼이 딸려 온다. 하나라도 빠지면 그 버튼을 아무도 모른다
  test('쓰는 블록은 모두, 문장 안의 것과 서식은 BlockNote에 없는 것이 모두 약속이 있다', () => {
    const ours = (schema: object, base: object) => Object.keys(schema).filter((name) => !(name in base) && !INTERNAL.includes(name));
    const of = (kind: string) => markdownSyntax.filter((syntax) => syntax.kind === kind).map(({ name }) => name);
    expect(of('block')).toEqual(expect.arrayContaining(ours(blockSchema, {})));
    expect(of('inline')).toEqual(expect.arrayContaining(ours(inlineContentSchema, defaultInlineContentSpecs)));
    expect(of('style')).toEqual(expect.arrayContaining(ours(styleSchema, defaultStyleSpecs)));
  });

  test('저장 표기를 더하는 기능은 모두 약속이 있다', () => {
    const silent = contribExtensions().filter(({ name, storage, storageRules, syntax }) => (storage || storageRules) && !syntax);
    expect(silent.map(({ name }) => name)).toEqual([]);
  });

  describe.each(markdownSyntax.map((syntax) => [syntax.name, syntax] as const))('%s', (name, { kind, example, reopensAs, alternates = [], attributes = {}, unsaved = [], hiddenProps = [] }) => {
    test.each([example, ...alternates])('그 모양으로 읽고 한 글자도 바꾸지 않고 적는다: %j', (markdown) => {
      const editor = open(markdown);
      if (kind !== 'text') expect(findAll(editor).map(({ type }) => type)).toContain(reopensAs ?? name);
      expect(written(editor)).toBe(markdown);
    });

    test('적을 수 있는 속성이 예시에 모두 있다', () => {
      for (const key of Object.keys(attributes)) expect(example).toMatch(key === 'id' ? /\{#|\bid=/ : new RegExp(`[{\\s]${key}(?==|\\s)`));
    });

    test('정해진 값은 모두 그대로 남는다', () => {
      for (const [key, { values = [] }] of Object.entries(attributes)) {
        for (const value of values) {
          const markdown = example.replace(new RegExp(`(?<=[{\\s])${key}="[^"]*"`), `${key}="${value}"`);
          expect(written(open(markdown))).toBe(markdown);
        }
      }
    });

    if (kind !== 'block' && kind !== 'inline') return;
    test('편집기의 속성은 저장되거나, 미저장 UI(unsaved) 또는 UI 꺼짐(hiddenProps)에 적혀 있다', () => {
      const schema: Record<string, any> = kind === 'block' ? blockSchema : inlineContentSchema;
      if (reopensAs) return expect(lostOnSave(name, example)).toEqual([...unsaved, ...hiddenProps].toSorted());
      const propSchema: Record<string, { default: unknown }> = schema[name].propSchema;
      const found = findAll(open(example)).find(({ type }) => type === name)!;
      // 예시에는 적을 수 있는 것이 모두 처음 값과 다르게 들어 있다
      const missing = Object.keys(propSchema).filter((key) => !SHAPE.includes(key) && found.props[key] === propSchema[key]!.default);
      expect(unsaved.filter((key) => hiddenProps.includes(key))).toEqual([]);
      expect(missing.toSorted()).toEqual([...unsaved, ...hiddenProps].toSorted());
    });
  });
});
