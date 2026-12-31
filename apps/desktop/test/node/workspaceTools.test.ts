import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ContextItem, TaskRequest, type Target } from 'contracts';
import { parseOutline } from 'editor-outline';
import { createLocalLightProvider } from 'filesystem/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { describeEditor } from '../../src/editor/common/documentGuide';
import { getAgentTool, type ToolCall } from '../../src/platform/agentTasks/common/agentTool';
import { ToolScope } from '../../src/platform/agentTasks/common/toolScope';
import { FileHostService, IFileHostService, moveAll } from '../../src/platform/files/node/fileService';
import { IEnvironmentService } from '../../src/platform/environment/common/environment';
import { IImageHostService } from '../../src/platform/images/common/images';
import { AppError } from '../../src/platform/ipc/common/appError';
import { ContractPeer, createTransportPair } from '../../src/platform/ipc/common/ipc';
import { IDatabase } from '../../src/platform/storage/common/storage';
import { openDatabase } from '../../src/platform/storage/node/databaseService';
import { IWorkspaceHostService } from '../../src/platform/workspaces/common/workspaces';
import { historyOf } from '../../src/sessions/contrib/chat/common/conversationCodec';
import { IAgentFilesHostService, type FileChanges } from '../../src/workbench/contrib/files/common/agentFiles';
import '../../src/workbench/contrib/files/node/workspaceTools';
import { ApprovePendingFile, IPendingFilesHostService, ListPendingFiles, RejectPendingFile, urisOf } from '../../src/workbench/contrib/pendingFiles/common/pendingFiles';
import { PendingFilesHostService } from '../../src/workbench/contrib/pendingFiles/node/pendingFiles.host.contribution';
import { IStagedImagesHostService, KeepStagedImages, ListStagedImages } from '../../src/workbench/contrib/stagedImages/common/stagedImages';
import { StagedImagesHostService } from '../../src/workbench/contrib/stagedImages/node/stagedImages.host.contribution';
import { ISearchIndexHostService } from '../../src/workbench/services/searchIndex/node/searchIndexHostService';

const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
const IMAGE = 'img_0123456789abcdef0123456789abcdef';
const cleanups: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

// DB를 만드는 것이 가장 느리다. 하나를 함께 쓰고, 기록은 작업 폴더마다 갈린다
let database: Awaited<ReturnType<typeof openDatabase>>;
let databaseFolder: string;
beforeAll(async () => {
  databaseFolder = mkdtempSync(join(tmpdir(), 'dd-workspace-tools-db-'));
  database = await openDatabase({ databasePath: join(databaseFolder, 'store.db'), backupsPath: join(databaseFolder, 'backups') });
});
afterAll(async () => {
  await database?.close();
  rmSync(databaseFolder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

type Role = ContextItem['role'];
interface Given {
  permission?: TaskRequest['permission'];
  execution?: TaskRequest['execution'];
  approval?: TaskRequest['approval'];
  /** 맡긴 폴더 */
  within?: string[];
  attached?: Record<string, Role>;
  excluded?: string[];
  settings?: Record<string, unknown>;
  /** 옮기면 고칠 링크가 든 문서 */
  linked?: string[];
  /** 화면이 돌려준 못 한 것 */
  failed?: string[];
  /** 물으면 안 된다고 한다 */
  denies?: boolean;
}
const at = (uri: string): Target => ({ uri, sourceId: null, snapshotId: null, anchor: null, label: uri });

/** 파일과 DB는 진짜를 쓴다 */
async function start(initial: Record<string, string>, { permission = 'allow_edits', execution, approval, within = [], attached = {}, excluded = [], settings = {}, linked = [], failed = [], denies = false }: Given = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'dd-workspace-tools-'));
  cleanups.push(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const provider = await createLocalLightProvider({ rootDir: join(folder, 'vault') });
  cleanups.push(() => provider.dispose());
  for (const [path, text] of Object.entries(initial)) await provider.writeFile(path, text);
  const workspace = { id: folder, files: provider };
  const workspaces = { current: workspace, require: () => workspace, onDidChange: () => ({ dispose: () => undefined }) } as never;
  for (const [key, value] of Object.entries({ 'files.attachments': 'beside', 'files.attachmentFolder': 'attachments', 'agent.confirmTrash': true, 'agent.confirmOutsideScope': true, ...settings })) await database.records.settings.put({ id: `user.${key}`, workspaceId: '', keys: {}, body: { key, value } });
  const files = new FileHostService(workspaces);
  cleanups.push(() => files.dispose());
  const [windowSide, hostSide] = createTransportPair();
  const [window, host] = [new ContractPeer(windowSide), new ContractPeer(hostSide)];
  const images = { read: async () => PNG, save: vi.fn(async () => ({ imageId: IMAGE, width: 1, height: 1 })) } as never;
  const staged = new StagedImagesHostService(host as never, files, images, database, workspaces);
  cleanups.push(() => staged.dispose());

  const changes: FileChanges[] = [];
  const change = async (each: FileChanges) => {
    changes.push(each);
    if (each.kind === 'move') await moveAll(provider, each.moves);
    if (each.kind === 'copy') await provider.copy(each.from, each.to);
    if (each.kind === 'trash') for (const uri of each.uris) if (!failed.includes(uri)) rmSync(join(folder, 'vault', uri), { recursive: true, force: true });
    return { links: linked.length, documents: linked.length, failed };
  };
  const agentFiles = { change };
  const environment = { agentWorkPath: join(folder, 'work') } as never;
  const pending = new PendingFilesHostService(host as never, environment, files, staged, agentFiles, database, workspaces);
  cleanups.push(() => pending.dispose());
  const services = new Map<unknown, unknown>([
    [IWorkspaceHostService, workspaces],
    [IFileHostService, files],
    [IEnvironmentService, environment],
    [IDatabase, database],
    [IImageHostService, images],
    [IStagedImagesHostService, staged],
    [IPendingFilesHostService, pending],
    [IAgentFilesHostService, agentFiles],
    [ISearchIndexHostService, { current: { planMove: async () => linked.map((path) => ({ path, replace: new Map(), count: 1 })) } }],
  ]);
  const request = TaskRequest.parse({
    taskId: 't1', conversationId: 'c1', prompt: '', activeDocument: null, openDocuments: [], snapshotIds: [], claimId: null, allowed: [], previousReview: [], resume: false,
    context: Object.entries(attached).map(([uri, role]) => ContextItem.parse({ id: uri, kind: 'document', role, preview: '', blocks: null, target: at(uri) })),
    scope: { uris: within, sourceIds: [], onlyListed: false, web: 'on' },
    permission,
    ...(execution !== undefined && { execution }),
    ...(approval !== undefined && { approval }),
    limits: { minutes: 5, rounds: 5, cost: null },
  });
  const created = new Set<string>();
  const asked: { text: string; why: string; everyTime?: boolean }[] = [];
  const finished = vi.fn();
  const call = {
    signal: new AbortController().signal,
    state: { run: { request } },
    scope: new ToolScope(request, excluded.map(at), false, created),
    report: vi.fn(),
    finishAs: finished,
    markCreated: (uri: string) => void created.add(uri),
    requireGrant: async (_subject: string, question: (typeof asked)[number]) => {
      asked.push(question);
      if (denies) throw new AppError('denied', '사람이 허락하지 않았습니다');
    },
  } as unknown as ToolCall;
  const run = (id: string, input: unknown) => getAgentTool(`workspace.${id}`)!.run({ get: (service: unknown) => services.get(service) } as never, input as never, call) as Promise<any>;
  return { run, provider, asked, changes, finished, window, pending, workspaceId: folder, scope: call.scope };
}

describe('에이전트의 파일 도구', () => {
  it('문서는 제목까지만 만들고, 만든 것은 이어서 고칠 수 있다', async () => {
    const { run, provider, scope, asked } = await start({ '다른.md': '' }, { permission: 'ask', attached: { '다른.md': 'edit' } });
    await run('createFolder', { path: '리서치' });
    await run('createDocument', { uri: '리서치/기획.md', title: '기획' });
    await run('createDocument', { uri: '리서치/개요.outline', title: '개요' });
    expect((await provider.readFile('리서치/기획.md')).content).toBe('# 기획\n');
    expect(parseOutline((await provider.readFile('리서치/개요.outline')).content).success).toBe(true);
    expect(asked.map(({ text }) => text)).toEqual(['리서치', '리서치/기획.md\n제목 「기획」', '리서치/개요.outline\n제목 「개요」']);
    expect(() => scope.requireEdit('리서치/기획.md', { onlyAdds: false })).not.toThrow();
    expect(() => scope.requireEdit('제삼.md', { onlyAdds: false })).toThrow('고칠 곳으로 고른 문서가 아닙니다');
    await expect(run('createDocument', { uri: '리서치/기획.md' })).rejects.toMatchObject({ code: 'conflict' });
  });

  it.each(['../밖', 'C:/밖', '.git/hooks', '.GIT/x', 'git~1/hooks', '글/.숨은'])('작업 폴더 밖과 숨은 폴더는 어느 도구로도 건드리지 못한다: %s', async (path) => {
    const { run, changes } = await start({ 'a.md': '' });
    await expect(run('createFolder', { path })).rejects.toThrow();
    await expect(run('createDocument', { uri: `${path}/a.md` })).rejects.toThrow();
    await expect(run('move', { moves: [{ from: 'a.md', to: `${path}/pre-commit` }] })).rejects.toThrow();
    await expect(run('copy', { from: 'a.md', to: `${path}/a.md` })).rejects.toThrow();
    await expect(run('trash', { uris: [path] })).rejects.toThrow();
    await expect(run('saveImage', { imageId: IMAGE, name: 'x', folder: path })).rejects.toThrow();
    expect(changes).toEqual([]);
  });

  it('맡긴 범위 밖은 있는지조차 알려 주지 않는다', async () => {
    const { run } = await start({ '글/a.md': '', '밖.md': '' }, { within: ['글'] });
    for (const from of ['밖.md', '없음.md']) {
      await expect(run('move', { moves: [{ from, to: '글/b.md' }] })).rejects.toMatchObject({ code: 'denied' });
      await expect(run('copy', { from, to: '글/b.md' })).rejects.toMatchObject({ code: 'denied' });
      await expect(run('trash', { uris: [from] })).rejects.toMatchObject({ code: 'denied' });
    }
  });

  it('옮기기는 화면에 맡긴다. 맡긴 문서면 「바로 고치기」에서 묻지 않는다', async () => {
    const { run, asked, changes, provider } = await start({ 'Case.md': '', '폴더/a.md': '' });
    await run('move', { moves: [{ from: 'Case.md', to: 'case.md' }, { from: '폴더', to: '새폴더' }, { from: '폴더/a.md', to: '새폴더/a.md' }] });
    expect(changes).toEqual([{ kind: 'move', moves: [{ from: 'Case.md', to: 'case.md' }, { from: '폴더', to: '새폴더' }] }]);
    expect(asked).toEqual([]);
    expect(await provider.exists('새폴더/a.md')).toBe(true);
  });

  it('참고로 붙였거나, 고르지 않았거나, 링크만 고칠 문서라도 맡기지 않은 것이면 매번 묻는다. 뺀 문서는 안 된다', async () => {
    const reference = await start({ '참고.md': '' }, { attached: { '참고.md': 'reference' } });
    await reference.run('move', { moves: [{ from: '참고.md', to: '참고2.md' }] });
    expect(reference.asked).toMatchObject([{ text: '참고.md → 참고2.md', everyTime: true }]);

    const unchosen = await start({ '고칠.md': '', '제삼.md': '' }, { attached: { '고칠.md': 'edit' }, linked: ['제삼.md'] });
    await unchosen.run('move', { moves: [{ from: '고칠.md', to: '고칠2.md' }] });
    expect(unchosen.asked).toMatchObject([{ text: '고칠.md → 고칠2.md\n링크도 고치는 문서 1개: 제삼.md', everyTime: true }]);

    const excluded = await start({ '글/뺀.md': '' }, { excluded: ['글/뺀.md'] });
    await expect(excluded.run('move', { moves: [{ from: '글', to: '글2' }] })).rejects.toThrow('사람이 뺀 문서');
    await expect(excluded.run('trash', { uris: ['글'] })).rejects.toThrow('사람이 뺀 문서');
  });

  it('서로 부딪치는 옮기기는 하나도 하지 않고 돌려보낸다', async () => {
    const { run, changes } = await start({ '폴더/a.md': '', 'b.md': '', 'c.md': '' });
    for (const moves of [
      [{ from: '폴더', to: '폴더/안' }],
      [{ from: '폴더', to: '새폴더' }, { from: '폴더/a.md', to: '밖으로.md' }],
      [{ from: 'b.md', to: 'z.md' }, { from: 'c.md', to: 'Z.md' }],
    ]) await expect(run('move', { moves })).rejects.toMatchObject({ code: 'invalid' });
    await expect(run('move', { moves: [{ from: 'b.md', to: 'c.md' }] })).rejects.toMatchObject({ code: 'conflict' });
    await expect(run('copy', { from: '폴더', to: '사본' })).rejects.toMatchObject({ code: 'invalid' });
    expect(changes).toEqual([]);
  });

  it('일부만 됐으면 그렇다고 알린다. 휴지통은 늘 묻는다', async () => {
    const { run, finished, asked } = await start({ 'a.md': '', 'b.md': '', '폴더/c.md': '' }, { failed: ['b.md'], linked: ['b.md'] });
    expect(await run('move', { moves: [{ from: 'a.md', to: 'a2.md' }] })).toMatchObject({ failedDocuments: ['b.md'] });
    expect(await run('trash', { uris: ['b.md', '폴더', '폴더/c.md'] })).toEqual({ uris: ['폴더'], failed: ['b.md'], waiting: false });
    expect(finished.mock.calls.map(([status]) => status)).toEqual(['partial', 'partial']);
    expect(asked).toMatchObject([{ text: 'b.md\n폴더', everyTime: true }]);
  });
});

describe('그림 보관', () => {
  const beside = { 'files.attachments': 'under', 'files.attachmentFolder': '이미지' };

  it('「바로 고치기」면 바로 저장하고, 이름은 늘 PNG다', async () => {
    const { run, provider, asked } = await start({ '글/a.md': '' }, { settings: beside });
    expect(await run('saveImage', { imageId: IMAGE, name: 'p.jpg', documentUri: '글/a.md', alt: '첫 화면' })).toMatchObject({ uri: '글/이미지/p.png', markdown: '![[글/이미지/p.png]]', outline: '- 첫 화면 ![[글/이미지/p.png]]', waiting: false, width: 1 });
    expect(await provider.exists('글/이미지/p.png')).toBe(true);
    expect(asked).toEqual([]);
  });

  it('승인받는 문서의 그림은 승인할 때까지 작업 폴더에 없지만 미리 보인다', async () => {
    const { run, provider, asked, window } = await start({ '글/a.md': '' }, { permission: 'ask', settings: beside });
    const saved = await run('saveImage', { imageId: IMAGE, name: 'p', documentUri: '글/a.md' });
    expect(saved).toMatchObject({ uri: '글/이미지/p.png', waiting: true });
    expect(asked).toEqual([]);
    expect(await provider.exists(saved.uri)).toBe(false);
    expect(await window.call(ListStagedImages, {})).toEqual({ uris: [saved.uri] });
    // 같은 그림을 또 맡겨도 하나다
    expect(await run('saveImage', { imageId: IMAGE, name: 'p', documentUri: '글/a.md' })).toMatchObject({ uri: saved.uri });

    await window.call(KeepStagedImages, { text: '그림이 없는 글' });
    expect(await provider.exists(saved.uri)).toBe(false);
    await window.call(KeepStagedImages, { text: `# 글\n\n${saved.markdown}\n` });
    expect(await provider.exists(saved.uri)).toBe(true);
    expect(await window.call(ListStagedImages, {})).toEqual({ uris: [] });
  });

  it('그사이 같은 이름의 다른 파일이 생겼으면 덮어쓰지 않고 실패한다', async () => {
    const { run, provider, window } = await start({ 'a.md': '' }, { permission: 'ask' });
    const { uri, markdown } = await run('saveImage', { imageId: IMAGE, name: 'p', documentUri: 'a.md' });
    await provider.writeFile(uri, '다른 것');
    await expect(window.call(KeepStagedImages, { text: markdown })).rejects.toMatchObject({ code: 'conflict' });
    expect((await provider.readFile(uri)).content).toBe('다른 것');
  });

  it('첨부 설정이 맡긴 범위 밖을 가리키면 「바로 고치기」여도 실제 자리를 보이고 묻는다', async () => {
    const { run, asked } = await start({ '글/a.md': '', '첨부/x.png': '먼저 있던 것' }, { within: ['글'], settings: { 'files.attachments': 'folder', 'files.attachmentFolder': '첨부' } });
    expect(await run('saveImage', { imageId: IMAGE, name: 'x', documentUri: '글/a.md' })).toMatchObject({ uri: '첨부/x 2.png' });
    expect(asked).toMatchObject([{ text: '첨부/x 2.png', everyTime: true }]);
  });
});

describe('대화와 안내서', () => {
  it('아웃라인 안내서(document.describe)에 파일·이미지 첨부 표기가 포함된다', () => {
    const outlineGuide = describeEditor('outline');
    expect(outlineGuide.some((item) => item.name === 'file' && item.notation.includes('![[그림.png]]'))).toBe(true);
  });

  it('historyOf는 이전 턴 도구에 담긴 캡처 imageId 요약을 다음 턴 대화에 이어 준다', () => {
    const history = historyOf(
      [
        { id: 'u1', parentId: null, role: 'user', parts: [{ type: 'text', text: '사이트 분석해 줘' }] },
        { id: 'a1', parentId: 'u1', role: 'assistant', end: 'done', parts: [{ type: 'tool', callId: 'call1' }, { type: 'text', text: '헤더와 카드 3열 구조입니다.' }] },
      ],
      () => true,
      (callId) => (callId === 'call1' ? [{ imageId: 'img_0123456789abcdef0123456789abcdef', label: '겨울 기획전', note: '127.0.0.1' }] : []),
    );
    expect(history[1]!.text).toContain('헤더와 카드 3열 구조입니다.');
    expect(history[1]!.text).toContain('img_0123456789abcdef0123456789abcdef');
    expect(history[1]!.text).toContain('겨울 기획전');
  });
});

describe('그림 눈으로 보기', () => {
  it('작업 폴더의 이미지 파일과 이전 캡처 imageId를 눈으로 확인할 수 있다', async () => {
    const { run, provider } = await start({ '글/a.md': '' }, { within: ['글', '이미지'] });
    await provider.writeBytes('이미지/shot.png', PNG);

    expect(await run('viewImage', { uri: '이미지/shot.png' })).toEqual({ imageId: IMAGE, uri: '이미지/shot.png', width: 1, height: 1 });
    expect(await run('viewImage', { imageId: IMAGE })).toEqual({ imageId: IMAGE, uri: null, width: 1, height: 1 });
    expect(await run('viewImage', { imageId: IMAGE, width: 400 })).toEqual({ imageId: IMAGE, uri: null, width: 1, height: 1 });
  });

  it('잘못된 인자·범위 밖·이미지가 아닌 파일은 거절한다', async () => {
    const { run, provider } = await start({ '글/a.md': '', '밖.png': '' }, { within: ['글'] });
    await provider.writeBytes('밖.png', PNG);

    await expect(run('viewImage', {})).rejects.toMatchObject({ code: 'invalid' });
    await expect(run('viewImage', { uri: '글/a.png', imageId: IMAGE })).rejects.toMatchObject({ code: 'invalid' });
    await expect(run('viewImage', { uri: '글/a.md' })).rejects.toMatchObject({ code: 'invalid' });
    await expect(run('viewImage', { uri: '밖.png' })).rejects.toMatchObject({ code: 'denied' });
    await expect(run('viewImage', { uri: '../밖.png' })).rejects.toMatchObject({ code: 'outside' });
  });
});

describe('승인 대기', () => {
  // 화면의 「승인받고 고치기」가 보내는 그대로
  const waiting: Given = { permission: 'ask', execution: 'auto', approval: 'review' };
  type Started = Awaited<ReturnType<typeof start>>;
  const items = async ({ window }: Started) => (await window.call(ListPendingFiles, {})).items;
  const approve = ({ window }: Started, id: string | null = null) => window.call(ApprovePendingFile, { id });
  const reject = ({ window }: Started, id: string | null = null) => window.call(RejectPendingFile, { id });

  it('새 문서와 폴더, 복사, 옮기기는 묻지 않고 바로 한다. 매번 묻기로 했으면 허락하지 않은 것은 하지 않는다', async () => {
    const all = [['createFolder', { path: '새폴더' }], ['createDocument', { uri: '새.md' }], ['copy', { from: 'a.md', to: 'b.md' }], ['move', { moves: [{ from: 'a.md', to: 'c.md' }] }]] as const;
    const denied = await start({ 'a.md': '글' }, { ...waiting, execution: 'ask', denies: true });
    for (const [id, input] of all) await expect(denied.run(id, input)).rejects.toMatchObject({ code: 'denied' });
    expect((await denied.provider.listDir('', { recursive: true })).map(({ path }) => path)).toEqual(['a.md']);

    const allowed = await start({ 'a.md': '글' }, waiting);
    for (const [id, input] of all) await allowed.run(id, input);
    expect(allowed.asked).toEqual([]);
    expect((await allowed.provider.listDir('', { recursive: true })).map(({ path }) => path).sort()).toEqual(['b.md', 'c.md', '새.md', '새폴더'].sort());
    expect(await items(allowed)).toEqual([]);
  });

  it('그림과 삭제는 묻지 않고 모아 두었다가, 승인하면 반영하고 거절하면 그대로 둔다', async () => {
    for (const isKept of [true, false]) {
      const app = await start({ 'a.md': '', '폴더/b.md': '' }, waiting);
      expect(await app.run('saveImage', { imageId: IMAGE, name: 'shot', folder: '이미지' })).toMatchObject({ uri: '이미지/shot.png', waiting: true });
      expect(await app.run('trash', { uris: ['a.md', '폴더'] })).toEqual({ uris: ['a.md', '폴더'], failed: [], waiting: true });
      await app.run('trash', { uris: ['a.md'] });
      expect([app.asked, app.changes, await app.provider.exists('이미지/shot.png')]).toEqual([[], [], false]);
      expect((await items(app)).map(urisOf)).toEqual([['이미지/shot.png'], ['a.md', '폴더']]);

      expect(await (isKept ? approve(app) : reject(app))).toEqual({ left: 0, failed: [] });
      expect([await app.provider.exists('이미지/shot.png'), await app.provider.exists('a.md'), await app.provider.exists('폴더/b.md')]).toEqual([isKept, !isKept, !isKept]);
    }
  });

  it('기다리는 사이 고쳤거나 이름을 바꾼 것은 버리지 않는다. 하나가 안 되어도 나머지는 한다', async () => {
    const app = await start({ '고침.md': '옛 글', '옮김.md': '글', '폴더/안.md': '', '그대로.md': '' }, waiting);
    for (const uri of ['고침.md', '옮김.md', '폴더', '그대로.md']) await app.run('trash', { uris: [uri] });
    await app.provider.writeFile('고침.md', '사람이 새로 쓴 글');
    await moveAll(app.provider, [{ from: '옮김.md', to: '새 이름.md' }]);
    await app.provider.writeFile('옮김.md', '같은 이름의 다른 글');
    await app.provider.writeFile('폴더/더함.md', '');

    const { left, failed } = await approve(app);
    expect(left).toBe(3);
    expect(failed).toEqual(['고침.md', '옮김.md', '폴더'].map((uri) => expect.objectContaining({ code: 'conflict', message: expect.stringContaining(uri) })));
    expect((await app.provider.listDir('', { recursive: true })).filter(({ kind }) => kind === 'file').map(({ path }) => path).sort()).toEqual(['고침.md', '새 이름.md', '옮김.md', '폴더/더함.md', '폴더/안.md'].sort());
    expect(await reject(app)).toEqual({ left: 0, failed: [] });
  });

  it('맡기지 않은 파일은 휴지통 확인을 꺼도 묻는다. 둘 다 끄면 묻지 않는다', async () => {
    const attached = { '참고.md': 'reference' } as const;
    const settings = { 'agent.confirmTrash': false };
    for (const execution of ['auto', 'ask'] as const) {
      const app = await start({ '참고.md': '' }, { ...waiting, execution, attached, settings });
      await app.run('trash', { uris: ['참고.md'] });
      expect(app.asked).toMatchObject([{ text: '참고.md', everyTime: true }]);
    }
    const direct = await start({ '참고.md': '' }, { attached, settings });
    await direct.run('trash', { uris: ['참고.md'] });
    expect(direct.asked).toHaveLength(1);
    const quiet = await start({ '참고.md': '' }, { attached, settings: { ...settings, 'agent.confirmOutsideScope': false } });
    await quiet.run('trash', { uris: ['참고.md'] });
    expect(quiet.asked).toEqual([]);
  });

  it('받은 파일 묶음은 자리가 찼으면 하나도 넣지 않고, 비운 뒤 다시 승인하면 겹치지 않게 넣는다', async () => {
    const app = await start({}, waiting);
    const bytes = (text: string) => new TextEncoder().encode(text);
    const files = [{ path: 'index.html', bytes: bytes('쪽') }, { path: 'files/a.css', bytes: bytes('꼴') }];
    expect(await app.pending.stageBundle({ folder: '스크랩', title: '쪽', files })).toEqual({ folder: '스크랩/쪽', uris: ['스크랩/쪽/index.html', '스크랩/쪽/files/a.css'] });
    expect((await app.pending.stageBundle({ folder: '스크랩', title: '쪽', files })).folder).toBe('스크랩/쪽 2');
    expect(await app.pending.stageFile({ folder: '', name: 'a.pdf', bytes: bytes('1') })).toBe('a.pdf');
    expect(await app.pending.stageFile({ folder: '', name: 'a.pdf', bytes: bytes('2') })).toBe('a 2.pdf');

    await app.provider.writeFile('스크랩/쪽/files/a.css', '사람의 것');
    expect(await approve(app)).toEqual({ left: 1, failed: [expect.objectContaining({ code: 'conflict', message: expect.stringContaining('스크랩/쪽/files/a.css') })] });
    expect(await app.provider.exists('스크랩/쪽/index.html')).toBe(false);
    expect((await app.provider.readFile('스크랩/쪽/files/a.css')).content).toBe('사람의 것');

    // 지난번에 반쯤 들어간 채 꺼졌어도 이어서 넣는다
    await app.provider.writeFile('스크랩/쪽/files/a.css', '꼴');
    expect(await approve(app)).toEqual({ left: 0, failed: [] });
    expect((await app.provider.listDir('', { recursive: true })).filter(({ kind }) => kind === 'file').map(({ path }) => path).sort()).toEqual(['a 2.pdf', 'a.pdf', '스크랩/쪽 2/files/a.css', '스크랩/쪽 2/index.html', '스크랩/쪽/files/a.css', '스크랩/쪽/index.html'].sort());
  });

  it('따로 보관하겠다고 한 그림을 거절해도, 승인을 기다리는 문서에 넣었으면 남는다', async () => {
    const app = await start({}, waiting);
    const { uri, markdown } = await app.run('saveImage', { imageId: IMAGE, name: 'shot', folder: '이미지' });
    await database.records.reviews.put({ id: `${app.workspaceId}:a.md`, workspaceId: app.workspaceId, keys: { uri: 'a.md' }, body: { text: markdown } } as never);
    await reject(app);
    expect(await app.window.call(ListStagedImages, {})).toEqual({ uris: [uri] });
  });
});
