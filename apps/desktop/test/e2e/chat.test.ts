import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

const samples = resolve(import.meta.dirname, '../../../../packages/renderer/dev/samples');
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '보고.md': '# 보고\n\n고객은 늘었다.\n\n매출은 1,240억이다.\n', '자료/메모.md': '고객 이야기\n' }, { args: ['--agent-provider=scripted'], copy: { '자료/보고서.pdf': join(samples, 'report.pdf') } });
  await app.page.getByRole('treeitem', { name: /보고/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-chat.png' }))));

const chat = () => app.page.locator('.app-chat');
const input = () => chat().locator('textarea.agent-input');
const replies = () => chat().locator('.agent-message[data-role="assistant"]');
const send = async (...lines: string[]) => {
  await app.page.getByRole('tab', { name: /AI 채팅/ }).click();
  await input().fill(lines.join('\n'));
  await input().press('Enter');
};
const idle = () => chat().getByRole('button', { name: /^(멈추기|중지|멈춤)/ }).waitFor({ state: 'detached' });

it('대화를 열고 시키면 본체가 한 일이 줄로 보인다', async () => {
  await app.page.getByRole('button', { name: 'AI 채팅' }).click();
  await chat().getByText('문서와 볼트 자료를 바탕으로 질문해 보세요').waitFor();
  await send('살펴보겠습니다', 'files.find {"how":"text","query":"고객"}', '다 했습니다');
  await replies().getByText('다 했습니다').waitFor();
  await replies().getByText(/"고객" · 문서 2개에서 2곳/).waitFor();
  await idle();
});

it('파일을 @로 부르거나 메뉴로 붙이면 조각이 되고, 보낸 말에 남는다', async () => {
  await app.page.getByRole('treeitem', { name: /자료/ }).click({ button: 'right' });
  await app.page.getByRole('menuitem', { name: '대화에 붙이기' }).click();
  await chat().getByRole('list', { name: '붙인 것' }).getByText('자료', { exact: true }).waitFor();
  await chat().getByText(/2개 \d+쪽/).waitFor();
  await input().fill('@메');
  await app.page.getByRole('option', { name: /메모/ }).click();
  await expect.poll(() => chat().getByRole('list', { name: '붙인 것' }).last().getByRole('listitem').count()).toBe(2);
  await chat().getByRole('button', { name: '자료의 쓰임' }).click();
  await app.page.getByRole('menuitem', { name: '이것만 보기' }).click();
  await send('files.find {"how":"text","query":"매출"}');
  // 「이것만」이라 폴더 밖의 문서는 찾지 못한다
  await replies().getByText(/"매출" · /).waitFor();
  expect(await replies().getByText(/"매출" · /).textContent()).not.toContain('1곳');
  await chat().locator('.agent-message[data-role="user"]').last().getByText('메모.md').waitFor();
  await idle();
});

it('묻는 것에 답하면 이어서 한다', async () => {
  await send('agent.askUser {"asks":[{"text":"어느 말로 쓸까요?","why":"문서마다 다릅니다","choices":[{"id":"a","label":"고객","detail":"","recommended":true},{"id":"b","label":"사용자","detail":"","recommended":false}]}]}', '!limit 더 할까요?', '끝');
  const card = chat().getByRole('alertdialog');
  await card.getByText('어느 말로 쓸까요?').waitFor();
  await app.page.screenshot({ path: 'out/e2e/chat-ask.png' });
  await card.getByRole('button', { name: '사용자' }).click();
  await card.getByText('더 할까요?').waitFor();
  await card.getByRole('button', { name: '더 하기' }).click();
  await replies().getByText('한도의 답: more').waitFor();
  await replies().getByText('사용자(으)로 고름').waitFor();
  await card.waitFor({ state: 'detached' });
  await idle();
});

it('할 일과 보조, 평가가 보인다', async () => {
  const evaluation = (extra: string) => `evaluation.save {"criteria":[{"id":"c1","text":"말이 하나로 맞음","must":true,"method":"text.leftover"},{"id":"c2","text":"근거가 있음","must":false,"method":"text.leftover"}]${extra}}`;
  await send(
    'task.save {"todos":[{"id":"1","text":"읽기","status":"done"},{"id":"2","text":"고치기","status":"doing"}]}',
    'agent.spawn {"name":"보조1","brief":{"goal":"메모를 읽는다","look":[],"doneWhen":"읽으면","returns":"한 줄","known":[],"limits":{"minutes":5,"rounds":1}}}',
    '@보조1 document.read {"uri":"자료/메모.md"}',
    evaluation(',"evaluationId":null'),
    '!wait 2500',
    evaluation(',"evaluationId":"${4.evaluation.evaluationId}","round":{"gaps":[{"id":"g1","what":"근거가 없음","fix":"자료를 찾는다","target":{"uri":"보고.md","label":"보고"},"criterionId":"c2","level":"nice"}],"change":null,"imageId":null}'),
    '다 봄',
  );
  await chat().locator('.app-todos').getByText('1/2').waitFor();
  const board = chat().getByRole('region', { name: '하는 일' });
  await board.getByText('보조1', { exact: true }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/chat-board.png' });
  await replies().getByText('다 봄').waitFor();
  await board.waitFor({ state: 'detached' });
  const card = chat().getByRole('region', { name: '평가' });
  await card.getByText('✕ 근거가 있음').waitFor();
  await card.getByRole('button', { name: '기록 보기' }).click();
  await app.page.locator('.app-evaluation').getByText('자료를 찾는다').waitFor();
  await app.page.screenshot({ path: 'out/e2e/chat-evaluation.png' });
});

it('자료를 읽고 마킹하면 한눈에 볼 수 있다', async () => {
  await send(
    'source.list {"targets":[{"uri":"자료/보고서.pdf","label":"보고서"}]}',
    'source.inspect {"sourceIds":["${1.sources.0.sourceId}"]}',
    '!wake',
    'marks.createSet {"request":"숫자 찾기","sourceIds":["${1.sources.0.sourceId}"],"labels":[{"id":"n","name":"숫자","meaning":"매출","shape":"highlight","tone":"warning","fields":[]}]}',
    'source.read {"target":{"uri":null,"sourceId":"${1.sources.0.sourceId}","label":"보고서"}}',
    'marks.add {"markSetId":"${3.set.markSetId}","viewingId":"${4.text.viewingId}","marks":[{"pieceIds":["${4.text.pieces.0.pieceId}"],"labelId":"n","reason":"첫 줄","fields":[]}],"readPages":[1]}',
    '자료 봄',
  );
  await replies().getByText('자료 봄').waitFor({ timeout: 20_000 });
  await app.page.screenshot({ path: 'out/e2e/chat-source.png' });
  await replies().getByRole('button', { name: '한눈에 보기' }).click();
  const board = app.page.locator('.app-analysis');
  await board.getByText('숫자 1').waitFor();
  await board.getByRole('img', { name: /1쪽 읽음/ }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/chat-analysis.png' });
});

it('주장을 나누고 원문으로 판정하면 근거 칸에 보이고, 하나만 다시 보게 한다', async () => {
  await send(
    'document.read {"uri":"보고.md"}',
    'claims.save {"claims":[{"target":{"uri":"보고.md","label":"매출","anchor":{"kind":"node","nodeId":"${1.content.blocks.2.nodeId}"}},"text":"매출은 1,240억이다","needs":true,"why":"숫자","blanks":[],"falseIf":null}]}',
    'source.list {"targets":[{"uri":"자료/보고서.pdf","label":"보고서"}]}',
    'marks.createSet {"request":"매출 근거","sourceIds":["${3.sources.0.sourceId}"],"labels":[{"id":"e","name":"근거","meaning":"매출","shape":"highlight","tone":"success","fields":[]}]}',
    'source.read {"target":{"uri":null,"sourceId":"${3.sources.0.sourceId}","label":"보고서"}}',
    'marks.add {"markSetId":"${4.set.markSetId}","viewingId":"${5.text.viewingId}","marks":[{"pieceIds":["${5.text.pieces.0.pieceId}"],"labelId":"e","reason":"매출 줄","fields":[]}],"readPages":[1]}',
    'verdict.save {"verdict":{"claimId":"${2.claims.0.claimId}","result":"partial","viewingIds":["${5.text.viewingId}"],"markIds":["${6.marks.0.markId}"],"comparisons":[{"name":"숫자","claimSays":"1,240억","sourceSays":"${5.text.pieces.0.text}","same":false,"how":null}],"reason":"숫자가 조금 다르다"}}',
    '판정함',
  );
  await replies().last().getByText('판정함').waitFor();
  await app.page.getByRole('treeitem', { name: /보고\.md/ }).click();
  await app.page.getByRole('tab', { name: '근거' }).click();
  const claim = app.page.getByRole('article', { name: '매출은 1,240억이다' });
  await claim.getByText('숫자가 조금 다르다').waitFor();
  await claim.getByRole('button').first().click();
  await claim.getByText('≠ 숫자').waitFor();
  await app.page.screenshot({ path: 'out/e2e/chat-evidence.png' });
  await claim.getByRole('button', { name: '이 판정만 다시 보기' }).click();
  await replies().last().getByText(/이 주장의 판정만 다시 봐 줘/).waitFor();
  await idle();
});

it('일하는 중에 보낸 말은 줄을 서고, 「지금 보내기」면 멈추지 않고 전한다', async () => {
  await send('!wait 2500', '이어서 함', '!wait 200', '마침');
  await send('표도 봐 줘');
  await chat().getByRole('button', { name: '지금 보내기' }).last().click();
  await replies().last().getByText('더한 말을 받음: 표도 봐 줘').waitFor();
  await replies().last().getByText('마침').waitFor();
  await idle();
});

it('멈추면 이어 할 수 있고, 같은 일로 이어진다', async () => {
  await send('files.find {"how":"folder","query":""}', '!wait 30000', '끝까지 함');
  await replies().last().getByText(/작업 폴더 · /).waitFor();
  await app.page.keyboard.press('Control+.');
  await replies().last().getByRole('button', { name: '이어 하기' }).click();
  await until(async () => expect(await chat().locator('.agent-message[data-role="user"]').last().textContent()).toContain('이어서 해 줘'));
  await app.page.keyboard.press('Control+.');
  await idle();
});

it('에이전트가 갑자기 꺼져도 화면은 살아 있고 이어 할 수 있다', async () => {
  await send('files.find {"how":"folder","query":""}', '!crash');
  await replies().last().getByRole('alert').waitFor();
  await replies().last().getByRole('button', { name: '이어 하기' }).waitFor();
  await send('다시 살아남');
  await replies().last().getByText('다시 살아남').waitFor();
});

it('다시 켜도 대화와 한 일이 그대로고, 끊긴 일은 끊겼다고 보인다', async () => {
  await send('files.find {"how":"text","query":"고객"}', '!wait 60000');
  await replies().last().getByText(/"고객" · /).waitFor();
  await app.restart();
  await app.page.getByRole('treeitem', { name: /보고/ }).waitFor();
  if (!(await chat().isVisible())) await app.page.getByRole('button', { name: 'AI 채팅' }).click();
  await replies().last().getByText(/"고객" · /).waitFor();
  await replies().last().getByRole('button', { name: '이어 하기' }).waitFor();
  await replies().getByText('다시 살아남').waitFor();
  await app.page.screenshot({ path: 'out/e2e/chat-restored.png' });
});

it('새 대화를 만들고 앞의 대화로 돌아간다', async () => {
  await chat().getByRole('button', { name: '새 대화' }).click();
  await send('두 번째 대화');
  await replies().getByText('두 번째 대화').waitFor();
  await chat().getByRole('button', { name: '대화 기록' }).click();
  await chat().getByRole('navigation').getByText(/살펴보겠습니다/).click();
  await replies().getByText('다시 살아남').waitFor();
});

it('화면에서 난 오류가 없다', () => {
  expect(app.errors).toEqual([]);
});
