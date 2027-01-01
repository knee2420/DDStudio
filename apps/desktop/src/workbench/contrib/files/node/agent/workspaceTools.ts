import { ImageId, Region, Target, Uri, type ActivityItem } from 'contracts';
import { createEmptyOutline, serializeOutline } from 'editor-outline';
import { z } from 'zod';
import { baseName, isInside, movedPath, parentOf, withoutExtension } from '../../../../../base/common/path';
import { isImage, isMarkdown, isOutline } from '../../../../../editor/common/editorRegistry';
import { approvalOf, ConfirmOutsideScopeSetting, ConfirmTrashSetting, executionOf } from '../../../../../platform/agentTasks/common/agentPermissions';
import { registerAgentTool, type ToolCall } from '../../../../../platform/agentTasks/common/agentTool';
import { withFileErrors } from '../../../../../platform/files/node/fileErrors';
import { IFileHostService } from '../../../../../platform/files/node/fileService';
import { IImageHostService } from '../../../../../platform/images/common/images';
import type { ServicesAccessor } from '../../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { readSetting } from '../../../../../platform/settings/node/settingsStorageService';
import { IDatabase } from '../../../../../platform/storage/common/storage';
import { IWorkspaceHostService } from '../../../../../platform/workspaces/common/workspaces';
import { AttachmentFolderSetting, AttachmentSetting, resolveAttachmentFolder } from '../../../../services/files/common/attachments';
import { ISearchIndexHostService } from '../../../../services/searchIndex/node/searchIndexHostService';
import { KeepLinksSetting } from '../../../backlinks/common/backlinks';
import { IPendingFilesHostService } from '../../../pendingFiles/common/pendingFiles';
import { IStagedImagesHostService } from '../../../stagedImages/common/stagedImages';
import { IAgentFilesHostService } from '../../common/agent/agentFiles';

type Move = { from: Uri; to: Uri };
const targetOf = (uri: Uri): Target => ({ uri, sourceId: null, snapshotId: null, anchor: null, label: baseName(uri) });
const itemOf = (label: string, uri: Uri | null, status: ActivityItem['status'], note: string | null = null): ActivityItem => ({ label, target: uri === null ? null : targetOf(uri), status, note });
/** 많으면 앞의 몇 개와 나머지 수만 */
const listed = (names: readonly string[], most = 5): string => names.slice(0, most).join(', ') + (names.length > most ? ` 외 ${names.length - most}개` : '');

/** 작업 폴더 안의 경로. 점으로 시작하는 폴더와 파일은 앱과 Git의 것이라 에이전트가 건드리지 않는다 */
function cleanWorkspacePath(raw: string, { allowEmpty = false }: { allowEmpty?: boolean } = {}): string {
  const trimmed = raw.trim().replaceAll('\\', '/').replace(/\/+$/, '');
  if (!trimmed) {
    if (allowEmpty) return '';
    throw new AppError('invalid', '경로가 비어 있습니다');
  }
  if (/^([a-z]:|\/)/i.test(trimmed)) throw new AppError('outside', '작업 폴더 안의 상대 경로만 됩니다');
  const parts = trimmed.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..' || /[<>:"|?*\u0000-\u001f]/.test(part))) {
    throw new AppError('outside', '작업 폴더 밖이나 올바르지 않은 경로입니다');
  }
  if (parts.some((part) => part.startsWith('.') || /^git~\d/i.test(part))) throw new AppError('denied', `숨은 폴더와 설정 파일은 다룰 수 없습니다: ${trimmed}`);
  return parts.join('/');
}

/** 물어야 하면 묻는다. 맡긴 것을 벗어나거나 버리는 일은, 끄지 않았으면 앞서 허락했어도 매번 묻는다 */
async function ask(
  accessor: ServicesAccessor,
  call: ToolCall,
  subject: string,
  question: { text: string; why: string },
  { isOutside = false, isTrash = false }: { isOutside?: boolean; isTrash?: boolean } = {},
): Promise<void> {
  const database = accessor.get(IDatabase);
  const mustAsk = executionOf(call.state.run.request) === 'ask' || (isOutside && (await readSetting(database, ConfirmOutsideScopeSetting))) || (isTrash && (await readSetting(database, ConfirmTrashSetting)));
  if (mustAsk) await call.requireGrant(subject, { ...question, everyTime: isOutside || isTrash });
}

/** 겹치는 부탁은 말없이 빼지 않고 돌려보낸다. 폴더를 따라 저절로 옮겨질 것만 뺀다 */
function planMoves(asked: readonly Move[]): Move[] {
  const all = asked.map(({ from, to }) => ({ from: cleanWorkspacePath(from), to: cleanWorkspacePath(to) })).filter(({ from, to }) => from !== to);
  const moves = all.filter(({ from, to }) => !all.some((other) => other.from !== from && isInside(from, other.from) && movedPath(from, other.from, other.to) === to));
  const targets = new Set<string>();
  for (const move of moves) {
    if (isInside(move.to, move.from)) throw new AppError('invalid', `폴더를 자기 안으로 옮길 수 없습니다: ${move.from}`);
    if (moves.some((other) => other !== move && isInside(move.from, other.from))) {
      throw new AppError('invalid', `폴더와 그 안의 것을 한 번에 다른 곳으로 옮길 수 없습니다: ${move.from}`, { hint: '안의 것을 먼저 옮기고, 폴더는 다음에 따로 옮기세요' });
    }
    if (targets.has(move.to.toLowerCase())) throw new AppError('invalid', `둘을 같은 자리로 옮길 수 없습니다: ${move.to}`);
    targets.add(move.to.toLowerCase());
  }
  return moves;
}

/** 내용은 늘 PNG다 */
function pngName(raw: string): string {
  const clean = baseName(raw.trim().replaceAll('\\', '/')).replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '').replace(/\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i, '');
  return `${clean || 'capture'}.png`;
}

function pngDimensions(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.byteLength >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[12] === 0x49 && bytes[13] === 0x48) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  return { width: 0, height: 0 };
}

registerAgentTool({
  id: 'workspace.createFolder',
  title: '폴더 만들기',
  description: '작업 폴더 안에 새 폴더(중간 경로 포함)를 만든다. 이미 있으면 그대로 둔다',
  input: { path: Uri },
  output: { uri: Uri },
  access: 'edit',
  feature: 'ai.files',
  target: ({ path }) => targetOf(path),
  say: { doing: ({ path }) => `폴더 만드는 중 · ${path}`, done: ({ uri }) => `폴더 준비함 · ${uri}` },
  async run(accessor, { path }, call) {
    const uri = cleanWorkspacePath(path);
    call.scope.requireFileChange(uri, { removes: false });
    await ask(accessor, call, 'workspace.createFolder', { text: uri, why: '작업 폴더 안에 새 폴더를 만듭니다' });
    await withFileErrors(() => accessor.get(IWorkspaceHostService).require().files.mkdir(uri));
    return { uri };
  },
});

registerAgentTool({
  id: 'workspace.createDocument',
  title: '새 문서 만들기',
  description: '작업 폴더에 제목만 있는 새 Markdown(.md) 또는 Outline(.outline) 문서를 만든다. 있던 파일은 덮어쓰지 않는다. 본문은 document.inspectBlocks로 본 뒤 document.applyBlocks·applyNodes로 넣는다',
  input: { uri: Uri, title: z.string().max(200).optional() },
  output: { uri: Uri },
  access: 'edit',
  feature: 'ai.files',
  target: ({ uri }) => targetOf(uri),
  say: { doing: ({ uri }) => `문서 만드는 중 · ${uri}`, done: ({ uri }) => `새 문서 만듦 · ${uri}` },
  async run(accessor, { uri: asked, title: given }, call) {
    const uri = cleanWorkspacePath(asked);
    if (!isMarkdown(uri) && !isOutline(uri)) throw new AppError('invalid', '.md 또는 .outline 확장자로 적어 주세요', { hint: '예: 보고서.md 또는 구조.outline' });
    call.scope.requireFileChange(uri, { removes: false });
    const files = accessor.get(IFileHostService);
    if (await files.exists(uri)) throw new AppError('conflict', `이미 있는 파일입니다: ${uri}`);
    const title = given?.replace(/\s+/g, ' ').trim() ?? '';
    await ask(accessor, call, 'workspace.createDocument', { text: title ? `${uri}\n제목 「${title}」` : uri, why: '제목만 있는 새 문서를 만듭니다. 본문은 따로 승인받습니다' });
    await files.write(uri, isOutline(uri) ? serializeOutline(createEmptyOutline(title || withoutExtension(baseName(uri)))) : title ? `# ${title}\n` : '', null);
    call.markCreated(uri);
    return { uri };
  },
});

registerAgentTool({
  id: 'workspace.move',
  title: '파일·폴더 옮기기와 이름 바꾸기',
  description: '작업 폴더 안의 파일이나 폴더를 옮기거나 이름을 바꾼다. 하나라도 옮기지 못하면 모두 제자리에 둔다. 링크 유지 설정이 켜져 있으면 다른 문서의 링크도 함께 고친다. 옮긴 문서를 이어서 고치려면 새 경로로 다시 읽는다',
  input: { moves: z.array(z.object({ from: Uri, to: Uri })).min(1).max(50) },
  output: { moved: z.array(z.object({ from: Uri, to: Uri })), updatedLinks: z.number(), updatedDocuments: z.number(), failedDocuments: z.array(Uri) },
  access: 'edit',
  feature: 'ai.files',
  say: {
    doing: ({ moves }) => `옮기는 중 · ${moves.length}개`,
    done: ({ moved, updatedLinks }) => `${moved.length}개 옮김${updatedLinks > 0 ? ` · 링크 ${updatedLinks}곳 맞춤` : ''}`,
  },
  async run(accessor, { moves: asked }, call) {
    const moves = planMoves(asked);
    if (moves.length === 0) return { moved: [], updatedLinks: 0, updatedDocuments: 0, failedDocuments: [] };
    for (const { from, to } of moves) {
      call.scope.requireFileChange(from, { removes: false });
      call.scope.requireFileChange(to, { removes: false });
    }
    const files = accessor.get(IFileHostService);
    for (const { from, to } of moves) {
      if (!(await files.exists(from))) throw new AppError('not_found', `없는 경로입니다: ${from}`);
      // 대소문자만 바꾸면 같은 파일이 「있다」고 나온다
      if (from.toLowerCase() !== to.toLowerCase() && (await files.exists(to))) throw new AppError('conflict', `이미 있는 경로입니다: ${to}`);
    }
    const keepsLinks = await readSetting(accessor.get(IDatabase), KeepLinksSetting);
    // 옮긴 뒤의 경로로 온다. 사람에게는 지금 이름으로 보인다
    const linked = keepsLinks ? (await accessor.get(ISearchIndexHostService).current.planMove(moves)).map(({ path }) => moves.reduce((uri, { from, to }) => movedPath(uri, to, from), path)) : [];
    const others = linked.filter((uri) => !moves.some(({ from }) => isInside(uri, from)));
    const beyond = [...moves.map(({ from }) => from), ...others].filter((uri) => !call.scope.isEntrusted(uri));
    await ask(
      accessor,
      call,
      'workspace.move',
      {
        text: moves.map(({ from, to }) => `${from} → ${to}`).join('\n') + (linked.length > 0 ? `\n링크도 고치는 문서 ${linked.length}개: ${listed(linked)}` : ''),
        why: `작업 폴더 안의 파일이나 폴더를 옮기고 이름을 바꿉니다${beyond.length > 0 ? `. 고치라고 맡기지 않은 것이 있습니다: ${listed(beyond)}` : ''}`,
      },
      { isOutside: beyond.length > 0 },
    );

    const created = moves.filter(({ from }) => call.scope.hasCreated(from));
    const { links, documents, failed } = await accessor.get(IAgentFilesHostService).change({ kind: 'move', moves }, call.signal);
    for (const { to } of created) call.markCreated(to);
    call.report({ items: [...moves.map(({ from, to }) => itemOf(`${from} → ${to}`, to, 'done')), ...failed.map((uri) => itemOf(uri, uri, 'blocked', '링크를 고치지 못했습니다'))] });
    if (failed.length > 0) call.finishAs('partial', `옮겼지만 링크를 고치지 못한 문서가 있습니다: ${listed(failed)}`);
    return { moved: moves, updatedLinks: links, updatedDocuments: documents, failedDocuments: failed };
  },
});

registerAgentTool({
  id: 'workspace.copy',
  title: '파일 복사하기',
  description: '작업 폴더 안의 파일 하나를 지정 경로로 복사한다. 폴더는 복사하지 않는다. 이미 있는 경로에는 덮어쓰지 않는다',
  input: { from: Uri, to: Uri },
  output: { uri: Uri },
  access: 'edit',
  feature: 'ai.files',
  target: ({ to }) => targetOf(to),
  say: { doing: ({ from, to }) => `복사하는 중 · ${baseName(from)} → ${to}`, done: ({ uri }) => `복사함 · ${uri}` },
  async run(accessor, { from: asked, to }, call) {
    const from = cleanWorkspacePath(asked);
    const uri = cleanWorkspacePath(to);
    call.scope.requireRead(from);
    call.scope.requireFileChange(uri, { removes: false });
    const { files } = accessor.get(IWorkspaceHostService).require();
    const found = await withFileErrors(() => files.find(from));
    if (!found) throw new AppError('not_found', `없는 파일입니다: ${from}`);
    if (found.kind !== 'file') throw new AppError('invalid', `폴더는 복사할 수 없습니다: ${from}`, { hint: '안의 파일을 하나씩 복사하세요' });
    if (await accessor.get(IFileHostService).exists(uri)) throw new AppError('conflict', `이미 있는 경로입니다: ${uri}`);
    await ask(accessor, call, 'workspace.copy', { text: `${from} → ${uri}`, why: '작업 폴더 안에 파일 사본을 만듭니다' });
    await accessor.get(IAgentFilesHostService).change({ kind: 'copy', from, to: uri }, call.signal);
    call.markCreated(uri);
    return { uri };
  },
});

registerAgentTool({
  id: 'workspace.trash',
  title: '휴지통으로 보내기',
  description: '작업 폴더 안의 파일이나 폴더를 휴지통으로 옮긴다. 사람이 허락해야 보낸다. waiting이면 아직 지우지 않았고, 사람이 승인하면 지워진다. 보내지 못한 것은 failed에 담긴다',
  input: { uris: z.array(Uri).min(1).max(50) },
  output: { uris: z.array(Uri), failed: z.array(Uri), waiting: z.boolean() },
  access: 'edit',
  feature: 'ai.files',
  say: { doing: ({ uris }) => `휴지통으로 보내는 중 · ${uris.length}개`, done: ({ uris, waiting }) => `${waiting ? '승인하면 휴지통으로 보냄' : '휴지통으로 보냄'} · ${uris.length}개` },
  async run(accessor, { uris: asked }, call) {
    const all = [...new Set(asked.map((uri) => cleanWorkspacePath(uri)))];
    // 폴더를 보내면 안의 것도 함께 간다
    const uris = all.filter((uri) => !all.some((other) => other !== uri && isInside(uri, other)));
    for (const uri of uris) call.scope.requireFileChange(uri, { removes: true });
    const files = accessor.get(IFileHostService);
    for (const uri of uris) if (!(await files.exists(uri))) throw new AppError('not_found', `없는 경로입니다: ${uri}`);
    const beyond = uris.filter((uri) => !call.scope.isEntrusted(uri));
    const { request } = call.state.run;
    // 맡기지 않은 것이 섞였으면 승인 대기에 두지 않고 그 자리에서 묻는다
    const asksNow = beyond.length > 0 && (await readSetting(accessor.get(IDatabase), ConfirmOutsideScopeSetting));
    if (executionOf(request) === 'auto' && approvalOf(request) === 'review' && !asksNow) {
      await accessor.get(IPendingFilesHostService).stageTrash(uris);
      call.report({ items: uris.map((uri) => itemOf(uri, uri, 'queued', '승인하면 버립니다')) });
      return { uris, failed: [], waiting: true };
    }
    await ask(accessor, call, 'workspace.trash', { text: uris.join('\n'), why: `고른 파일이나 폴더를 휴지통으로 보냅니다${beyond.length > 0 ? `. 고치라고 맡기지 않은 것이 있습니다: ${listed(beyond)}` : ''}` }, { isOutside: beyond.length > 0, isTrash: true });
    const { failed } = await accessor.get(IAgentFilesHostService).change({ kind: 'trash', uris }, call.signal);
    call.report({ items: uris.map((uri) => (failed.includes(uri) ? itemOf(uri, uri, 'blocked', '보내지 못했습니다') : itemOf(uri, null, 'done'))) });
    if (failed.length > 0) call.finishAs('partial', `휴지통으로 보내지 못한 것이 있습니다: ${listed(failed)}`);
    return { uris: uris.filter((uri) => !failed.includes(uri)), failed, waiting: false };
  },
});

registerAgentTool({
  id: 'workspace.saveImage',
  title: '캡처 그림을 작업 폴더에 보관',
  description: '앱 이미지 저장소(imageId)의 캡처 PNG를 지정 폴더 또는 대상 문서의 첨부 설정 위치에 둔다. 돌려준 markdown·outline 문법을 고치지 말고 document.applyBlocks·applyNodes로 바로 넣는다. waiting이면 사람이 문서나 그림을 승인할 때 파일이 생긴다',
  input: {
    imageId: ImageId,
    name: z.string().min(1).max(160),
    documentUri: Uri.optional(),
    folder: Uri.optional(),
    width: z.int().min(32).max(2_400).optional(),
    region: Region.optional(),
    alt: z.string().max(160).optional(),
  },
  output: { uri: Uri, fileName: z.string(), markdown: z.string(), outline: z.string(), width: z.number(), height: z.number(), waiting: z.boolean() },
  access: 'edit',
  feature: 'ai.files',
  say: { doing: ({ name }) => `그림 보관하는 중 · ${name}`, done: ({ uri, waiting }) => (waiting ? `그림 준비함 · 승인하면 ${uri}에 저장` : `그림 보관함 · ${uri}`) },
  async run(accessor, { imageId: asked, name, documentUri, folder, width, region, alt }, call) {
    if (documentUri === undefined && folder === undefined) throw new AppError('invalid', 'documentUri 또는 folder 중 하나는 있어야 합니다');
    const document = documentUri === undefined ? null : cleanWorkspacePath(documentUri);
    if (document !== null) call.scope.requireRead(document);
    let setting: string;
    if (folder !== undefined) {
      const clean = cleanWorkspacePath(folder, { allowEmpty: true });
      if (clean !== '') call.scope.requireFileChange(clean, { removes: false });
      setting = clean || '/';
    } else {
      const database = accessor.get(IDatabase);
      setting = resolveAttachmentFolder(...(await Promise.all([readSetting(database, AttachmentSetting), readSetting(database, AttachmentFolderSetting)])));
    }

    const images = accessor.get(IImageHostService);
    const original = await images.read(asked);
    const imageId = region === undefined && width === undefined ? asked : (await images.save(original, { ...(region && { region }), ...(width && { width }) })).imageId;
    const bytes = imageId === asked ? original : await images.read(imageId);

    const files = accessor.get(IFileHostService);
    const beside = document ?? '';
    const place = await files.placeAttachment(beside, pngName(name), bytes, setting);
    // 승인 대기 모드면 문서 첨부든 폴더 단독이든 승인할 때까지 작업 폴더에 쓰지 않는다
    const waits = approvalOf(call.state.run.request) === 'review';
    const isOutside = !call.scope.canRead(place.uri);
    if (place.isNew && (isOutside || !waits)) {
      await ask(accessor, call, 'workspace.saveImage', { text: place.uri, why: `캡처한 그림을 작업 폴더에 새 이미지 파일로 저장합니다${isOutside ? '. 맡긴 범위 밖의 자리입니다' : ''}` }, { isOutside });
    }
    const uri = !place.isNew ? place.uri : waits ? await accessor.get(IStagedImagesHostService).stage({ imageId, document, name: pngName(name), bytes, folder: setting }) : await files.saveAttachment(beside, pngName(name), bytes, setting);
    const waiting = waits && place.isNew;
    if (waiting && document === null) {
      await accessor.get(IPendingFilesHostService).stageImage(uri, imageId);
    }

    const fileName = baseName(uri);
    // 아직 없는 파일은 이름만으로 찾을 수 없다
    const link = !waiting && document !== null && parentOf(document) === parentOf(uri) ? fileName : uri;
    call.report({ target: targetOf(uri) });
    return { uri, fileName, markdown: `![[${link}]]`, outline: `- ${alt?.trim() || withoutExtension(fileName)} ![[${link}]]`, ...pngDimensions(bytes), waiting };
  },
});

registerAgentTool({
  id: 'workspace.viewImage',
  title: '그림 눈으로 보기',
  description: '작업 폴더의 이미지 파일(uri)이나 이전 차례에 남은 캡처(imageId)를 눈으로 본다. uri와 imageId 중 하나만 준다. 큰 그림은 region·width로 필요한 자리만 크게 볼 수 있다',
  input: {
    uri: Uri.optional(),
    imageId: ImageId.optional(),
    width: z.int().min(100).max(2_400).optional(),
    region: Region.optional(),
  },
  output: { imageId: ImageId, uri: Uri.nullable(), width: z.number(), height: z.number() },
  access: 'read',
  say: {
    doing: ({ uri, imageId }) => `그림 보는 중 · ${uri ? baseName(uri) : imageId ?? ''}`,
    done: ({ uri, width, height }) => `그림 봄 · ${uri ? baseName(uri) : '캡처'}${width > 0 ? ` (${width}×${height})` : ''}`,
  },
  async run(accessor, { uri: askedUri, imageId: askedId, width, region }, call) {
    if ((askedUri === undefined) === (askedId === undefined)) {
      throw new AppError('invalid', 'uri와 imageId 중 하나만 적어 주세요');
    }
    const images = accessor.get(IImageHostService);
    if (askedId !== undefined) {
      const original = await images.read(askedId);
      if (region === undefined && width === undefined) {
        return { imageId: askedId, uri: null, ...pngDimensions(original) };
      }
      const saved = await images.save(original, { ...(region && { region }), ...(width && { width }) });
      return { ...saved, uri: null };
    }
    const uri = cleanWorkspacePath(askedUri!);
    if (!isImage(uri)) {
      throw new AppError('invalid', '그림 파일(.png, .jpg, .webp 등)만 볼 수 있습니다', { hint: '텍스트나 SVG 원문은 document.read로 읽으세요' });
    }
    call.scope.requireRead(uri);
    const { bytes } = await accessor.get(IFileHostService).readBytes(uri);
    const saved = await images.save(bytes, { ...(region && { region }), ...(width && { width }) });
    call.report({ target: targetOf(uri) });
    return { ...saved, uri };
  },
});
