import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launchApp, openTrace, type RunningApp } from './app';

// Google의 도구를 앱에 묶어도 도는지 본다. 서버는 가짜고 통신은 진짜다
interface Sent { contents: { role: string; parts: { text?: string; functionResponse?: unknown }[] }[]; tools: { functionDeclarations: { name: string }[] }[]; generationConfig?: { thinkingConfig?: { includeThoughts?: boolean; thinkingLevel?: string } } }
const sent: Sent[] = [];
const server = createServer((request, response) => {
  void (async () => {
    if (request.headers['x-goog-api-key'] !== 'test-key') return void response.writeHead(403).end('{}');
    if (request.url!.includes('/models?')) return void response.end(JSON.stringify({ models: [{ name: 'models/gemini-3-test', displayName: '시험 모델', supportedGenerationMethods: ['generateContent'] }, { name: 'models/embed', supportedGenerationMethods: ['embedContent'] }] }));
    let body = '';
    for await (const chunk of request) body += String(chunk);
    sent.push(JSON.parse(body) as Sent);
    const parts = sent.length === 1 ? [{ text: '문서부터 봐야겠다', thought: true }, { functionCall: { name: 'document.read', args: { uri: '보고.md' } } }] : [{ text: '고객이 늘었습니다' }];
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.end(`data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10 } })}\r\n\r\n`);
  })();
});
let app: RunningApp;
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  app = await launchApp({ '보고.md': '# 보고\n\n고객은 늘었다.\n' }, { args: ['--telemetry'], env: { GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } });
});
afterAll(async () => (await app?.close(), server.closeAllConnections(), server.close()));

it('Gemini: 키를 넣고 고르면 문서를 읽고 답한다', async () => {
  const { page } = app;
  await page.getByRole('button', { name: 'AI 채팅' }).click();
  const chat = page.locator('.app-chat');
  await chat.getByRole('button', { name: /에이전트 연결/ }).click();
  await page.getByRole('menuitem', { name: /에이전트 설정/ }).click();
  const card = page.getByRole('region', { name: 'Google Gemini' });
  await card.getByLabel('API 키').fill('test-key');
  await card.getByRole('button', { name: '키 저장' }).click();
  await card.getByRole('button', { name: '키 지우기' }).waitFor();
  await card.getByRole('button', { name: '이어지는지 확인하기' }).click();
  await card.getByText(/모델 1개/).waitFor();
  await card.getByText('제공 안 함').waitFor();
  await card.getByRole('combobox', { name: '모델' }).click();
  await page.getByRole('option', { name: '시험 모델' }).click();
  await card.getByRole('combobox', { name: '추론 강도' }).click();
  await page.getByRole('option', { name: 'Low' }).click();
  await card.getByRole('button', { name: '이것으로 쓰기' }).click();
  await card.getByRole('button', { name: '쓰는 중' }).waitFor();
  await chat.locator('textarea.agent-input').fill('무엇이 늘었지?');
  await chat.locator('textarea.agent-input').press('Enter');
  const reply = chat.locator('.agent-message[data-role="assistant"]').last();
  await reply.getByText('고객이 늘었습니다').waitFor({ timeout: 40_000 });
  await reply.getByText(/보고\.md 읽음/).waitFor();
  expect(sent).toHaveLength(2);
  expect(sent[0]!.generationConfig?.thinkingConfig?.includeThoughts).toBe(true);
  expect(sent[0]!.generationConfig?.thinkingConfig?.thinkingLevel).toBe('LOW');
  expect(sent[0]!.tools[0]!.functionDeclarations.map((tool) => tool.name)).toContain('document.read');
  expect(JSON.stringify(sent[1]!.contents.at(-1))).toContain('고객은 늘었다');
  await card.getByText(/오늘: 모델 2번 · 보낸 200 · 받은 20 토큰/).waitFor();
  // 연결의 이름이 길어도 보내기 단추가 칸 밖으로 밀리지 않는다
  const send = (await chat.getByRole('button', { name: '보내기', exact: true }).boundingBox())!;
  const area = (await page.locator('.app-right-body').boundingBox())!;
  expect(area.x + area.width).toBeLessThanOrEqual(1440);
  expect(send.x + send.width).toBeLessThan(area.x + area.width);
  await page.screenshot({ path: 'out/e2e/gemini.png' });
  // 보낸 것과 돌아온 것이 모두 남고 어긋난 것이 없다
  const verdicts = await openTrace(page);
  expect(Object.entries(verdicts).filter(([, verdict]) => verdict === 'bad')).toEqual([]);
  expect(verdicts).toMatchObject({ 'pack.parts': 'ok', 'input.prompt': 'ok', 'input.tools': 'ok', 'react.run': 'ok', 'react.observe': 'ok', 'react.memory': 'ok', 'react.answer': 'ok' });
  await page.locator('.app-trace').getByText('문서부터 봐야겠다').waitFor();
  await page.screenshot({ path: 'out/e2e/agent-trace-gemini.png' });
  expect(app.errors).toEqual([]);
});
