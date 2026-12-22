import { describe, expect, test } from 'vitest';
import { editorExtensions } from '../../src/index';
import { TestHighlight } from './testHighlight';

const names = (extensions: ReturnType<typeof editorExtensions>) => extensions.map((extension) => extension.name);

describe('editorExtensions', () => {
  test('바탕 확장의 이름은 겹치지 않는다', () => {
    const base = names(editorExtensions());
    expect(base).toContain('starterKit');
    expect(base).toEqual([...new Set(base)]);
  });

  test('바깥 확장은 바탕 뒤에 붙는다', () => {
    expect(names(editorExtensions([TestHighlight]))).toEqual([...names(editorExtensions()), 'testHighlight']);
  });
});
