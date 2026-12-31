import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { parseOutline } from 'editor-outline';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';
import { startModelServer } from './fakeModelServer';

const KEY = 'sk-e2e-not-a-real-key';
const PAGE = `<!doctype html><html lang="ko"><head><title>겨울 기획전</title><style>
:root{--brand:#0055ff} body{margin:0;font:16px/24px Arial} header{padding:16px;background:var(--brand);color:#fff}
.list{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;padding:24px} .card{height:400px;border-radius:12px;background:#ffe08a;padding:16px}
@media (max-width:700px){.list{grid-template-columns:1fr}}</style></head><body><header><h1>겨울 기획전</h1></header>
<main class="list">${Array.from({ length: 6 }, (_, index) => `<article class="card"><h3>상품 ${index + 1}</h3></article>`).join('')}</main></body></html>`;

let app: RunningApp;
let model: Awaited<ReturnType<typeof startModelServer>>;
const servers: Server[] = [];
let site: string;

beforeAll(async () => {
  mkdirSync('out/e2e', { recursive: true });
  const server = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE));
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  model = await startModelServer(KEY);
  app = await launchApp({ '기존글.md': '# 기존 메모\n' }, { args: [`--web-origins=${site}`] });
  await app.page.getByRole('treeitem', { name: /^기존글/ }).click();
});

afterAll(async () => {
  await app?.close();
  model?.close();
  for (const server of servers) (server.closeAllConnections(), server.close());
});

afterEach(async ({ task }) => {
  if (task.result?.state === 'fail') await app.page.screenshot({ path: 'out/e2e/failed-workspaceWebCapture.png' });
});

it('한 번 웹 페이지를 조사한 뒤 다음 턴에서 폴더·문서(.md/.outline)를 만들고 캡처 이미지를 첨부한다', async () => {
  const { page } = app;
  const box = page.locator('.app-chat');
  await page.getByRole('button', { name: 'AI 채팅' }).click();
  await box.getByRole('button', { name: /에이전트 연결/ }).click();
  await page.getByRole('menuitem', { name: /에이전트 설정/ }).click();
  const server = page.getByRole('region', { name: '다른 모델 서버', exact: true });
  await server.getByLabel('주소').fill(model.url);
  await server.getByLabel('주소').press('Enter');
  await server.getByLabel(/API 키/).fill(KEY);
  await server.getByRole('button', { name: '키 저장' }).click();
  await until(async () => expect(await server.getByLabel(/API 키/).inputValue()).toBe(''));
  await server.getByRole('button', { name: '이어지는지 확인하기' }).click();
  await server.getByText(/모델 2개/).waitFor();
  await server.getByRole('combobox', { name: '모델' }).click();
  await page.getByRole('option', { name: 'large' }).click();
  await server.getByRole('button', { name: '이것으로 쓰기' }).click();
  await server.getByRole('button', { name: '쓰는 중' }).waitFor();

  const lastTool = <T>(request: { messages: { role: string; content: unknown }[] }): T =>
    JSON.parse(String(request.messages.findLast(({ role }) => role === 'tool')!.content)) as T;
  const historyImageId = (request: { messages: { role: string; content: unknown }[] }): string => {
    const joined = request.messages.map(({ content }) => (typeof content === 'string' ? content : JSON.stringify(content))).join('\n');
    const hit = /img_[0-9a-f]{32}/.exec(joined);
    if (!hit) throw new Error(`history에 imageId가 없습니다:\n${joined}`);
    return hit[0];
  };
  let savedMd = '';
  let savedOutline = '';

  // 1턴: 웹 페이지 조사
  model.replies.push(
    { call: { name: 'web_openPage', input: () => ({ url: `${site}/shop` }) } },
    { call: { name: 'web_capturePage', input: (req) => ({ pageId: lastTool<{ page: { pageId: string } }>(req).page.pageId, width: 390, screens: 1 }) } },
    { call: { name: 'web_inspectPage', input: (req) => ({ pageId: lastTool<{ page: { pageId: string } }>(req).page.pageId, width: 1280 }) } },
    { text: ['겨울 기획전 페이지를 분석했습니다. 상단 #0055ff 헤더 아래 3열 상품 카드 그리드 구조입니다.'] },
  );

  await page.getByRole('tab', { name: /AI 채팅/ }).click();
  const input = box.locator('textarea.agent-input');
  await input.fill(`${site}/shop 이 사이트 디자인을 분석해 줘`);
  await input.press('Enter');
  const allowOnce = box.getByRole('button', { name: '이번만' });
  const firstAnswer = box.getByText('상단 #0055ff 헤더 아래');
  await allowOnce.or(firstAnswer).first().waitFor();
  if (await allowOnce.count()) await allowOnce.click();
  await firstAnswer.waitFor();

  // 2턴: 앞선 조사 내용 + history에 실려 온 imageId로 폴더·문서(.md, .outline) 작성 및 캡처 첨부
  // 바로 고치기 모드로 전환해 도구 파일 생성 및 본문 쓰기가 막힘없이 이어지는지 확인한다
  await box.getByRole('button', { name: /고칠 권한/ }).click();
  await page.getByRole('menuitem', { name: /바로 고치기/ }).click();

  model.replies.push(
    { call: { name: 'workspace_createFolder', input: () => ({ path: '리서치' }) } },
    { call: { name: 'workspace_createDocument', input: () => ({ uri: '리서치/기획전.md', title: '겨울 기획전 분석' }) } },
    {
      call: {
        name: 'workspace_saveImage',
        input: (req) => ({
          imageId: historyImageId(req),
          name: 'desktop-hero',
          folder: '리서치/이미지',
          documentUri: '리서치/기획전.md',
          width: 640,
          alt: '첫 화면',
        }),
      },
    },
    {
      call: {
        name: 'document_inspectBlocks',
        input: (req) => {
          const saved = lastTool<{ markdown: string; outline: string }>(req);
          savedMd = saved.markdown;
          savedOutline = saved.outline;
          return { uri: '리서치/기획전.md' };
        },
      },
    },
    {
      call: {
        name: 'document_applyBlocks',
        input: (req) => {
          const inspected = lastTool<{ content: { snapshotId: string; blocks: { nodeId: string }[] } }>(req).content;
          return {
            uri: '리서치/기획전.md',
            snapshotId: inspected.snapshotId,
            batchId: 'b1',
            reason: '웹 조사 결과와 캡처 첨부',
            operations: [
              {
                op: 'insert',
                after: inspected.blocks[0]!.nodeId,
                content: `## 레이아웃 요약\n\n상단 #0055ff 헤더 아래 3열 상품 카드 그리드입니다.\n\n${savedMd}`,
              },
            ],
          };
        },
      },
    },
    { call: { name: 'workspace_createDocument', input: () => ({ uri: '리서치/요약.outline', title: '겨울 기획전 요약' }) } },
    { call: { name: 'document_inspectBlocks', input: () => ({ uri: '리서치/요약.outline' }) } },
    {
      call: {
        name: 'document_applyNodes',
        input: (req) => {
          const inspected = lastTool<{ content: { snapshotId: string } }>(req).content;
          return {
            uri: '리서치/요약.outline',
            snapshotId: inspected.snapshotId,
            batchId: 'b2',
            reason: '아웃라인 요약과 캡처 첨부',
            operations: [{ op: 'insert', after: '', content: `- 겨울 기획전 구조\n  ${savedOutline}` }],
          };
        },
      },
    },
    { text: ['리서치/기획전.md와 리서치/요약.outline에 조사 내용과 캡처 이미지를 첨부했습니다.'] },
  );

  await input.fill('방금 조사한 내용을 바탕으로 리서치 폴더에 기획전.md와 요약.outline 문서를 만들고 캡처 화면도 첨부해 줘');
  await input.press('Enter');
  await box.getByText('캡처 이미지를 첨부했습니다').waitFor();

  // 디스크 검증
  const imgPath = join(app.vault, '리서치', '이미지', 'desktop-hero.png');
  await until(() => expect(existsSync(imgPath)).toBe(true));
  expect(readFileSync(imgPath).subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  await until(() => expect(readFileSync(join(app.vault, '리서치', '기획전.md'), 'utf8')).toContain('![[리서치/이미지/desktop-hero.png]]'));
  const outlineRaw = readFileSync(join(app.vault, '리서치', '요약.outline'), 'utf8');
  const parsedOutline = parseOutline(outlineRaw);
  expect(parsedOutline.success).toBe(true);
  if (parsedOutline.success) {
    expect(parsedOutline.document.rootNodes[0]?.children[0]?.file?.target).toBe('리서치/이미지/desktop-hero.png');
  }

  // 실제 UI에서 .md와 .outline 모두 첨부된 그림이 그려지는지 확인
  const folderItem = page.locator('.app-explorer').getByRole('treeitem', { name: '리서치', exact: true });
  await folderItem.waitFor();
  await folderItem.click();

  await page.locator('.app-explorer').getByRole('treeitem', { name: '기획전.md' }).click();
  await until(async () =>
    expect(await page.locator('.app-block-editor img:visible').evaluateAll((imgs) => imgs.some((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0))).toBe(true),
  );

  await page.locator('.app-explorer').getByRole('treeitem', { name: '요약.outline' }).click();
  await until(async () =>
    expect(await page.locator('.app-outline-editor img:visible').evaluateAll((imgs) => imgs.some((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0))).toBe(true),
  );

  expect(app.errors).toEqual([]);
});
