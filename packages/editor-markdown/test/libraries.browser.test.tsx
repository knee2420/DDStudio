import { Packer } from 'docx';
import { applyDevTools, removeDevTools } from 'prosemirror-dev-toolkit';
import { defaultDocxSerializer, DocxSerializer } from 'prosemirror-docx';
import { expect, onTestFinished, test } from 'vitest';
import { IndexeddbPersistence } from 'y-indexeddb';
import { Doc } from 'yjs';
import { contribExtensions, createEditor } from '../src/index';
import { openEditor } from './openEditor';

test('y-indexeddb: 저장한 문서를 다시 열면 그대로 있다', async () => {
  const name = `note-${crypto.randomUUID()}`;
  const first = new IndexeddbPersistence(name, new Doc());
  await first.whenSynced;
  first.doc.getText('t').insert(0, '남은 글');
  await first.destroy();
  const second = new IndexeddbPersistence(name, new Doc());
  onTestFinished(() => second.clearData());
  await second.whenSynced;
  expect(second.doc.getText('t').toString()).toBe('남은 글');
});

test('prosemirror-dev-toolkit: 우리 편집기에 붙는다', async () => {
  const { editor } = await openEditor('글\n');
  applyDevTools(editor.view);
  onTestFinished(() => removeDevTools());
  await expect.poll(() => document.querySelector('prosemirror-dev-toolkit')).not.toBeNull();
});

// 이 패키지는 Node가 바로 불러오지 못한다(CJS 파일이 ESM으로 표시됨). 번들러를 거치는 화면이나 묶은 main에서 쓴다
test('prosemirror-docx: 글과 표시를 Word 문서로 옮긴다', async () => {
  // 이름이 prosemirror-schema와 달라 이어 준다
  const { nodes, marks } = defaultDocxSerializer;
  const serializer = new DocxSerializer(
    { ...nodes, bulletList: nodes['bullet_list']!, orderedList: nodes['ordered_list']!, listItem: nodes['list_item']! },
    { ...marks, bold: marks['strong']!, italic: marks['em']! },
  );
  const editor = createEditor({ markdown: '# 보고서\n\n본문 **강조**\n\n- 항목\n', extensions: contribExtensions() });
  onTestFinished(() => editor.destroy());
  // sections를 빼면 본문이 통째로 빈 파일이 나온다
  const doc = serializer.serialize(editor.state.doc, { getImageBuffer: () => new Uint8Array(), sections: [{}] });
  const zip = await Packer.toBlob(doc);
  expect(await readZipEntry(zip, 'word/document.xml')).toMatch(/보고서[\s\S]*<w:b\b[^>]*>[\s\S]*강조[\s\S]*항목/);
});

/** zip에서 파일 하나를 꺼낸다 (중앙 목록에서 자리를 찾는다) */
async function readZipEntry(zip: Blob, name: string): Promise<string> {
  const bytes = new Uint8Array(await zip.arrayBuffer());
  const view = new DataView(bytes.buffer);
  for (let at = 0; at < bytes.length - 46; at += 1) {
    if (view.getUint32(at, true) !== 0x02014b50) continue;
    const nameLength = view.getUint16(at + 28, true);
    if (new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)) !== name) continue;
    const start = view.getUint32(at + 42, true);
    const data = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
    const packed = new Blob([bytes.slice(data, data + view.getUint32(at + 20, true))]);
    if (view.getUint16(at + 10, true) === 0) return packed.text();
    return new Response(packed.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  throw new Error(`${name}이 없습니다`);
}
