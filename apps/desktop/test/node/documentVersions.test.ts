import { expect, it } from 'vitest';
import { buildChangeTree, placesOf } from '../../src/workbench/contrib/versions/common/changeTree';
import type { VersionChange } from '../../src/workbench/contrib/versions/common/versions';

const change = (uri: string, kind: VersionChange['kind'] = 'modified', oldUri: string | null = null): VersionChange => ({ uri, kind, oldUri, contentChanged: true });
const drawn = (changes: VersionChange[]) => {
  const { children } = buildChangeTree(changes);
  const lines = (id: string | null, depth: number): string[] => (children.get(id) ?? []).flatMap((node) => [`${'  '.repeat(depth)}${node.label}`, ...lines(node.id, depth + 1)]);
  return lines(null, 0);
};

it('바뀐 파일만으로 트리를 만들고, 하나로 이어지는 폴더는 잇고, 폴더를 먼저 놓는다', () => {
  expect(drawn([change('a.md'), change('앱/화면/둘.md'), change('앱/화면/하나.md'), change('자료/깊은/곳/글.md'), change('자료/글.md')])).toEqual([
    '앱/화면', '  둘.md', '  하나.md', '자료', '  깊은/곳', '    글.md', '  글.md', 'a.md',
  ]);
});

it('지운 파일과 같은 이름의 폴더가 있어도 섞이지 않는다', () => {
  const tree = buildChangeTree([change('메모', 'deleted'), change('메모/새 글.md', 'added')]);
  expect(tree.nodes.get('메모')!.change!.kind).toBe('deleted');
  expect(tree.ancestors.get('메모/새 글.md')).toEqual(['메모/']);
});

it('폴더에는 그 아래의 바뀐 파일이 모두 있고, 옮긴 파일은 옛 자리까지 본다', () => {
  const tree = buildChangeTree([change('가/나/하나.md'), change('가/둘.md', 'moved', '옛/둘.md'), change('셋.md')]);
  expect(placesOf(tree.nodes.get('가/')!.changes)).toEqual(['가/나/하나.md', '가/둘.md', '옛/둘.md']);
});
