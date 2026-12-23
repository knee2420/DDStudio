import { featurePage } from '../featurePage';

const LIMIT = 1024;

export default featurePage({
  order: 9,
  title: 'Attachment',
  does: '파일을 끌어 놓거나, 붙여 넣거나, 골라서 함께 보냅니다. 그림은 작게 미리 보입니다.',
  cannot: `파일의 위치가 아니라 내용을 통째로 넘깁니다. 그래서 크기 제한이 있습니다(기본 20MB, 이 쪽은 시험하려고 ${LIMIT}바이트).`,
  ours: 'AgentUiProvider의 maxAttachmentBytes, Draft의 attachments',
  original: 'AttachmentPrimitive, ComposerPrimitive (AddAttachment · Attachments · AttachmentDropzone)',
  provider: { maxAttachmentBytes: LIMIT },
  checks: [
    {
      title: '끌어 놓은 파일을 함께 보낸다',
      steps: '작은 파일을 입력창에 끌어 놓고 보낸다.',
      async run(t) {
        await t.drop(new File(['회의 내용'], '회의록.txt', { type: 'text/plain' }));
        await t.expect('입력창에 붙는다', () => t.text('.agent-composer .agent-attachment-name'), (s) => s === '회의록.txt');
        await t.ask('요약해줘');
        await t.expect('보낸 메시지에 보인다', () => t.text('.agent-bubble .agent-attachment-name'), (s) => s === '회의록.txt');
        const received = () => t.demo.runs[0]?.context.attachments[0];
        await t.expect('에이전트가 내용까지 받는다', () => {
          const url = received()?.dataUrl ?? '';
          return new TextDecoder().decode(Uint8Array.from(atob(url.split(',')[1] ?? ''), (c) => c.charCodeAt(0)));
        }, (s) => s === '회의 내용');
        await t.expect('한 번만 보낸다', () => t.demo.runs.length, (n) => n === 1);
        await t.expect('메시지가 겹쳐 보이지 않는다', () => t.all('[data-role=user]').length, (n) => n === 1);
      },
    },
    {
      title: '너무 큰 파일은 이유를 알리고 보내지 않는다',
      steps: `${LIMIT}바이트보다 큰 파일을 놓고 글을 보낸다. 파일을 뺀 뒤 다시 보낸다.`,
      async run(t) {
        await t.drop(new File([new Uint8Array(LIMIT + 1)], '큰파일.bin'));
        await t.expect('이유가 보인다', () => t.text('.agent-attachment [role=alert]'), (s) => s.includes('너무 커서'));
        await t.ask('이것 봐줘');
        await t.expect('쓴 글이 입력창에 남는다', () => (t.all('[aria-label="메시지 입력"]')[0] as HTMLTextAreaElement).value, (s) => s === '이것 봐줘');
        await t.expect('에이전트에게 가지 않았다', () => t.demo.runs.length, (n) => n === 0);
        await t.click('붙인 파일 빼기');
        await t.press('Enter');
        await t.expect('파일을 빼면 간다', () => t.demo.runs[0]?.prompt ?? '', (s) => s === '이것 봐줘');
      },
    },
    {
      title: '붙인 파일을 뺀다',
      steps: '파일을 놓고 ×를 누른다.',
      async run(t) {
        await t.drop(new File(['a'], 'a.txt', { type: 'text/plain' }));
        await t.click('붙인 파일 빼기');
        await t.expect('사라진다', () => t.all('.agent-attachment').length, (n) => n === 0);
      },
    },
  ],
});
