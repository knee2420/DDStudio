import type { CompareItem } from 'contracts';
import { baseName } from '../../../../../base/common/path';
import { ISnapshotHostService } from '../../../../../platform/snapshots/common/snapshots';
import { registerCompareMethod } from '../../common/compareMethod';

/** 본문의 표시와 아래의 각주가 짝이 맞는지 */
export function pairFootnotes(text: string): { paired: string[]; noNote: string[]; noMark: string[] } {
  const code = /(^|\n)(```|~~~)[\s\S]*?\n\2|`[^`\n]+`/g;
  const plain = text.replaceAll(code, '');
  const notes = new Set([...plain.matchAll(/^\[\^([^\]]+)\]:/gm)].map((match) => match[1]!));
  const marks = new Set([...plain.matchAll(/\[\^([^\]]+)\](?!:)/g)].map((match) => match[1]!));
  return { paired: [...marks].filter((id) => notes.has(id)), noNote: [...marks].filter((id) => !notes.has(id)), noMark: [...notes].filter((id) => !marks.has(id)) };
}

registerCompareMethod({
  id: 'footnotes.pair',
  title: '각주 짝 맞추기',
  needs: ['각주가 있는 문서'],
  counts: ['맞음', '각주 없음', '표시 없음'],
  show: 'list',
  refs: { kinds: ['document'], optional: false },
  options: {},
  async run(accessor, { refs }, call) {
    const counts = { 맞음: 0, '각주 없음': 0, '표시 없음': 0 };
    const items: CompareItem[] = [];
    for (const { id: uri } of refs) {
      const { paired, noNote, noMark } = pairFootnotes((await accessor.get(ISnapshotHostService).read(call.taskId, uri)).content);
      counts.맞음 += paired.length;
      counts['각주 없음'] += noNote.length;
      counts['표시 없음'] += noMark.length;
      const add = (id: string, note: string) => items.push({ label: `${baseName(uri)} · [^${id}]`, refs: [], target: { uri, sourceId: null, snapshotId: null, anchor: { kind: 'quote', exact: `[^${id}]`, prefix: '', suffix: '' }, label: baseName(uri) }, ok: false, note });
      for (const id of noNote) add(id, '본문에 표시만 있고 각주가 없습니다');
      for (const id of noMark) add(id, '각주만 있고 본문에 표시가 없습니다');
    }
    return { counts, items };
  },
});
