import type { DocumentEditor } from '../../common/DocumentEditor';
import { writeTypedLink } from '../../common/documentLink';
import { blockNoteMediaKind } from '../../common/fileKind';
import { insertBlockNodes, type DropPlace } from '../../common/moveBlocks';

/** 파일에 맞는 BlockNote 블록의 종류. 지원하지 않는 파일은 file(또는 백링크) */
function blockTypeOf(editor: DocumentEditor, { name, type }: File): string {
  const media = blockNoteMediaKind(name);
  if (media && media in editor.schema.blockSpecs) return media;
  const accepts = (rule: string) => (rule.startsWith('.') ? name.toLowerCase().endsWith(rule.toLowerCase()) : rule === '*/*' || (rule.endsWith('/*') ? type.startsWith(rule.slice(0, -1)) : type === rule));
  const specs = Object.values(editor.schema.blockSpecs) as { config: { type: string }; implementation: { meta?: { fileBlockAccept?: string[] } } }[];
  // 그 밖의 모든 것을 받는 파일 블록은 맨 나중에 본다
  return specs.find(({ config, implementation }) => config.type !== 'file' && implementation.meta?.fileBlockAccept?.some(accepts))?.config.type ?? 'file';
}

/** 넣은 자리 옆의 빈 줄은 지운다. 빈 문서에 놓으면 빈 줄이 남지 않는다 */
export function removeIfEmpty(editor: DocumentEditor, { blockId, side }: DropPlace): void {
  const block = editor.getBlock(blockId);
  if ((side === 'before' || side === 'after') && block?.type === 'paragraph' && Array.isArray(block.content) && block.content.length === 0 && block.children.length === 0) editor.removeBlocks([blockId]);
}

const asBacklink = (editor: DocumentEditor): boolean => 'wikilink' in editor.schema.inlineContentSpecs;

/** 컴퓨터에서 끌어 온 파일들을 그 자리에 차례대로 넣고, Vault에 사본 저장 후 BlockNote 블록 또는 백링크로 연결한다 */
export async function insertFiles(editor: DocumentEditor, files: readonly File[], place: DropPlace): Promise<void> {
  const { blockContainer, paragraph } = editor.pmSchema.nodes;
  const added = files.map((file) => {
    const type = blockTypeOf(editor, file);
    return { file, id: crypto.randomUUID() as string, type, isBacklink: type === 'file' && asBacklink(editor) };
  });
  editor.transact(() => {
    if (!insertBlockNodes(editor, place, added.map(({ id }) => blockContainer!.create({ id }, paragraph!.create())))) return;
    for (const { file, id, type, isBacklink } of added) {
      if (!isBacklink) editor.updateBlock(id, { type, props: { name: file.name } });
    }
    removeIfEmpty(editor, place);
  });
  for (const { file, id, isBacklink } of added) {
    if (!editor.getBlock(id)) continue;
    const saved = await editor.uploadFile?.(file, id).catch(() => undefined);
    if (!editor.getBlock(id)) continue;
    if (saved === undefined) {
      // 저장하지 못했으면 자리로 둔 빈 줄도 남기지 않는다. 파일 블록은 이름을 보인 채 남아 다시 넣을 수 있다
      if (isBacklink) removeIfEmpty(editor, { blockId: id, side: 'after' });
      continue;
    }
    if (isBacklink && typeof saved === 'string') {
      const short = writeTypedLink({ target: saved }) !== null;
      editor.updateBlock(id, {
        type: 'paragraph',
        content: [{ type: 'wikilink', props: { target: saved, heading: '', label: '', short } }] as never,
      });
    } else {
      editor.updateBlock(id, typeof saved === 'string' ? { props: { url: saved } } : { ...saved });
    }
  }
}
