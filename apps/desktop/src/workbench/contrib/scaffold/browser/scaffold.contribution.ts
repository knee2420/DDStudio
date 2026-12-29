import './scaffold.css';
import type { Uri } from 'contracts';
import { createEmptyOutline, serializeOutline } from 'editor-outline';
import { nodesToMarkdown, readHeadings, type ScaffoldNode } from 'scaffold-sync';
import { joinPath, parentOf } from '../../../../base/common/path';
import { registerDocumentDrop } from '../../../../editor/browser/documentDrops';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { readBlocks } from '../../../../editor/common/documentText';
import { applyOperations } from '../../../../editor/common/editOperations';
import { isMarkdown, isOutline } from '../../../../editor/common/editorRegistry';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { registerDocumentSide } from '../../../common/documentSides';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { linkToDocument } from '../../../services/files/common/documentLinks';
import { IFileService } from '../../../services/files/common/fileService';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { ILibraryService, nameOf } from '../../library/common/library';
import { registerTemplateSeeder } from '../../templates/common/templates';
import { IMirrorsService, SCAFFOLD_SIDE, SendToDocument, SendToOutline } from '../common/scaffold';
import './mirrorsService';
import { HEADING_DRAG_TYPE, ScaffoldView } from './scaffoldView';
import { SectionZoomBar } from './sectionZoom';

registerDocumentSide({ id: SCAFFOLD_SIDE, title: '목차', order: 1, component: ScaffoldView, canShow: ({ uri }) => isMarkdown(uri) });
registerDocumentLayer({ id: 'sectionZoom', place: 'top', order: 1, component: SectionZoomBar });
// 화면을 켤 때부터 글이 바뀌는 것을 지켜본다
windowContributions.register('mirrors', class { constructor(readonly mirrors: IMirrorsService) {} }, [IMirrorsService]);

registerTemplateSeeder({
  id: 'scaffold',
  async run(accessor, { uris }) {
    const outlineUri = uris.find(isOutline);
    const documentUri = uris.find(isMarkdown);
    if (!outlineUri || !documentUri) return;
    const files = accessor.get(IFileService);
    const [outlineFile, docFile] = await Promise.all([files.read(outlineUri), files.read(documentUri)]);
    const blocks = readBlocks(outlineUri, outlineFile.content).filter((block) => block.text.trim() !== '');
    const titles = new Set(readHeadings(docFile.content).map(({ title }) => title));
    const pairs = blocks.filter((block) => titles.has(block.text)).map((block) => ({ outlineUri, nodeId: block.nodeId, documentUri, text: block.text }));
    if (pairs.length > 0) await accessor.get(IMirrorsService).add(pairs);
  },
});

const activeOf = (accessor: ServicesAccessor, is: (uri: Uri) => boolean, name: string): { uri: Uri; text: string } => {
  const uri = accessor.get(IEditorService).active.get()?.uri;
  const text = uri ? accessor.get(ITextFileService).get(uri)?.text : undefined;
  if (!uri || text === undefined || !is(uri)) throw new AppError('invalid', `${name}를 열고 하세요`);
  return { uri, text };
};
async function freeUri(accessor: ServicesAccessor, from: Uri, extension: string): Promise<Uri> {
  const taken = new Set(await accessor.get(IDocumentIndex).all());
  for (let count = 1; ; count += 1) {
    const uri = joinPath(parentOf(from), `${nameOf(from)}${count === 1 ? '' : ` ${count}`}.${extension}`);
    if (!taken.has(uri)) return uri;
  }
}
/** 제목이 있는 것만 불릿으로. 본문은 문서에 남는다 */
const toBullets = (nodes: readonly ScaffoldNode[], depth = 0): string => nodes.map(({ text, children }) => `${'  '.repeat(depth)}- ${text}\n${toBullets(children, depth + 1)}`).join('');

registerAction(SendToOutline, { title: '목차를 아웃라인으로 보내기', icon: 'outline', feature: 'scaffold', when: 'documentOpen', menus: [{ id: MenuId.DocumentMore, group: '4_scaffold', order: 1 }] }, async (accessor) => {
  const [library, mirrors, files, editors] = [accessor.get(ILibraryService), accessor.get(IMirrorsService), accessor.get(IFileService), accessor.get(IEditorService)];
  const { uri: from, text } = activeOf(accessor, isMarkdown, 'Markdown 문서');
  const headings = readHeadings(text);
  if (headings.length === 0) throw new AppError('not_found', '보낼 제목이 없습니다');
  const uri = await freeUri(accessor, from, 'outline');
  const titles = headingsToNodes(headings);
  const content = applyOperations(uri, serializeOutline(createEmptyOutline(nameOf(from))), [{ op: 'insert', after: '', content: toBullets(titles) }]);
  await files.write(uri, content, null);
  const blocks = readBlocks(uri, content).filter((block) => block.text !== '');
  await mirrors.add(headings.flatMap(({ title }, index) => (blocks[index]?.text === title ? [{ outlineUri: uri, nodeId: blocks[index].nodeId, documentUri: from, text: title }] : [])));
  await library.copy(from, uri);
  await editors.open({ uri, sourceId: null, anchor: null }, { beside: true });
  return { uri };
});
registerAction(SendToDocument, { title: '아웃라인을 문서로 보내기', icon: 'file', feature: 'scaffold', when: 'documentOpen', menus: [{ id: MenuId.DocumentMore, group: '4_scaffold', order: 2 }] }, async (accessor) => {
  const [library, mirrors, files, editors] = [accessor.get(ILibraryService), accessor.get(IMirrorsService), accessor.get(IFileService), accessor.get(IEditorService)];
  const { uri: from, text } = activeOf(accessor, isOutline, '아웃라인');
  const blocks = readBlocks(from, text).filter((block) => block.text.trim() !== '');
  if (blocks.length === 0) throw new AppError('not_found', '보낼 불릿이 없습니다');
  const uri = await freeUri(accessor, from, 'md');
  const nest = (parentId: string | null): ScaffoldNode[] => blocks.filter((block) => (block.parentId ?? null) === parentId).map((block) => ({ text: block.text, note: '', children: nest(block.nodeId) }));
  const content = `# ${nameOf(from)}\n\n${nodesToMarkdown(nest(null), { level: 2 })}`;
  await files.write(uri, content, null);
  const titles = new Set(readHeadings(content).map(({ title }) => title));
  await mirrors.add(blocks.filter((block) => titles.has(block.text)).map((block) => ({ outlineUri: from, nodeId: block.nodeId, documentUri: uri, text: block.text })));
  await library.copy(from, uri);
  await editors.open({ uri, sourceId: null, anchor: null }, { beside: true });
  return { uri };
});

function headingsToNodes(headings: ReturnType<typeof readHeadings>, parentId: string | null = null): ScaffoldNode[] {
  return headings.filter((heading) => heading.parentId === parentId).map(({ id, title }) => ({ text: title, note: '', children: headingsToNodes(headings, id) }));
}

registerDocumentDrop({
  type: HEADING_DRAG_TYPE,
  read: (accessor, data, { uri }) => {
    const heading = JSON.parse(data) as { uri: string; title: string };
    return heading.uri === uri ? `[[#${heading.title}]]` : linkToDocument(accessor.get(IDocumentIndex), heading.uri, heading.title);
  },
});
