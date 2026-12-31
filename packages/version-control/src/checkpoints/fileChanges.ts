import type { FileContent, FileDiffEntry, FileMeta, WorkspaceFile } from '../contract/types';
import { diffWorkspace } from '../review/workspaceDiff';

export type ReadSide = (files: readonly FileMeta[], from: 'before' | 'after') => Promise<readonly WorkspaceFile[]>;

/**
 * 두 때의 파일 목록을 견준다. 이름을 바꾸며 고친 파일을 알아볼 때만 내용을 읽는다.
 * known은 지문마다의 내용이다. 다음 비교에서도 쓸 것만 남겨 돌려준다
 */
export async function compareFiles(before: Record<string, FileMeta>, after: Record<string, FileMeta>, read: ReadSide, known: ReadonlyMap<string, FileContent> = new Map()): Promise<{ changes: FileDiffEntry[]; texts: Map<string, FileContent> }> {
  const gone = Object.values(before).filter((meta) => meta.kind === 'text' && !after[meta.path]);
  const born = Object.values(after).filter((meta) => meta.kind === 'text' && !before[meta.path]);
  const texts = new Map<string, FileContent>();
  // 많이 바뀐 때는 비교기도 비슷한 파일을 찾지 않는다
  if (gone.length > 0 && born.length > 0 && gone.length * born.length <= 10_000) {
    for (const [side, metas] of [['before', gone], ['after', born]] as const) {
      const unknown: FileMeta[] = [];
      for (const meta of metas) {
        const content = known.get(meta.hash) ?? texts.get(meta.hash);
        if (content === undefined) unknown.push(meta);
        else texts.set(meta.hash, content);
      }
      if (unknown.length === 0) continue;
      const hashes = new Map(unknown.map((meta) => [meta.path, meta.hash]));
      // 내용을 읽을 수 없으면 이름 변경 대신 삭제와 추가로 보인다
      for (const file of await read(unknown, side).catch(() => [])) texts.set(hashes.get(file.path)!, file.content);
    }
  }
  // 내용이 없는 파일은 빈 바이트로 알려 비슷한지 보지 않게 한다
  return { changes: diffWorkspace(before, after, ({ hash }) => texts.get(hash) ?? new Uint8Array()), texts };
}
