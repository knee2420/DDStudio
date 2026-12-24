import { createEmptyOutline, createOutlineEditorStore, createOutlineModel, parseOutline, ROOT_ID, serializeOutline } from 'editor-outline';
import { newSequence } from 'editor-sequence';
import type { TreeItem, TreeProvider } from 'navigator';
import { createFileTreeProvider } from 'navigator/files';
import { FileProblem, type Files } from './files';

export const EXTENSION = '.seq.outline';
export const isSequence = (path: string) => path.endsWith(EXTENSION);
export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const titleOf = (path: string) => nameOf(path).replace(EXTENSION, '');
export const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');
const join = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

/** 옵시디언의 아웃라인 플러그인이 파일마다 짝 노트(.md)와 「이미지」 폴더를 만든다. 우리가 볼 것이 아니라서 감춘다 */
const isShown = ({ label, isFolder }: TreeItem) => (isFolder ? label !== '이미지' : label.endsWith('.outline'));

/** 파일 트리. 시퀀스 파일은 확장자를 감추고, 이름을 바꿀 때 다시 붙인다 */
export function createSequenceTree(files: Files, onMoved: (map: (id: string) => string) => void): TreeProvider {
  const base = createFileTreeProvider(files);
  const full = (id: string, name: string) => (isSequence(id) && !name.endsWith(EXTENSION) ? name + EXTENSION : name);
  return {
    ...base,
    async getChildren(parentId, signal) {
      const items = await base.getChildren(parentId, signal);
      return items.filter(isShown).map((item) => (isSequence(item.id) ? { ...item, label: titleOf(item.id) } : item));
    },
    validateName: (id, name) => base.validateName!(id, name.trim() && full(id, name)),
    async rename(id, name) {
      const map = await base.rename!(id, full(id, name));
      if (map) onMoved(map);
      return map;
    },
    async move(ids, target) {
      const map = await base.move!(ids, target);
      if (map) onMoved(map);
      return map;
    },
  };
}

/** 이미 있는 이름이면 뒤에 숫자를 붙여 가며 만든다 */
async function createWithFreeName(make: (name: string) => Promise<unknown>, base: string): Promise<string> {
  for (let n = 1; ; n += 1) {
    const name = n === 1 ? base : `${base} ${n}`;
    try {
      await make(name);
      return name;
    } catch (error) {
      if (!(error instanceof FileProblem && error.code === 'ALREADY_EXISTS') || n > 99) throw error;
    }
  }
}

export async function createSequenceFile(files: Files, folder: string): Promise<string> {
  const content = (title: string) => {
    const model = createOutlineModel(createEmptyOutline(title));
    createOutlineEditorStore(model)
      .getState()
      .applyPatch([{ op: 'insert_after', targetId: ROOT_ID, inside: true, items: newSequence(['사람', '화면', 'agent 본체', 'workbench 본체']) }]);
    return serializeOutline(model.getDocument());
  };
  const name = await createWithFreeName((one) => files.writeFile(join(folder, one + EXTENSION), content(one), null), '새 시나리오');
  return join(folder, name + EXTENSION);
}

export async function createFolder(files: Files, folder: string): Promise<string> {
  const taken = new Set((await files.listDir(folder)).map((entry) => entry.name));
  let name = '새 폴더';
  for (let n = 2; taken.has(name); n += 1) name = `새 폴더 ${n}`;
  await files.mkdir(join(folder, name));
  return join(folder, name);
}

export async function duplicateFile(files: Files, path: string): Promise<string> {
  const original = (await files.readFile(path)).content;
  // 부르기는 문서의 id로 원문을 찾는다. 사본이 원문과 같은 id를 쓰면 어느 것인지 알 수 없다
  const parsed = parseOutline(original);
  const content = parsed.success ? serializeOutline({ ...parsed.document, id: createEmptyOutline().id }) : original;
  const folder = parentOf(path);
  const extension = isSequence(path) ? EXTENSION : nameOf(path).slice(nameOf(path).lastIndexOf('.'));
  const base = nameOf(path).slice(0, -extension.length);
  const name = await createWithFreeName((one) => files.writeFile(join(folder, one + extension), content, null), `${base} 사본`);
  return join(folder, name + extension);
}
