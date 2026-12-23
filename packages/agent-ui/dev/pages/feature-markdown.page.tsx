import { MARKDOWN_ANSWER } from '../fakeAgent';
import { featurePage } from '../featurePage';

const md = '[data-role=assistant] .agent-markdown';

export default featurePage({
  order: 2.5,
  title: 'Markdown',
  does: '답변의 제목, 표, 목록, 코드, 링크를 꾸며서 보입니다. 글이 다 들어오기 전에도 기호가 드러나지 않습니다.',
  cannot: '코드에 색을 입히거나 수식과 그림표(mermaid)를 그리지는 않습니다. 웹에 있는 그림은 저절로 불러오지 않고 링크로 보입니다. 에이전트가 속아서 정보를 밖으로 내보내는 것을 막기 위해서입니다.',
  ours: 'AgentThread 안에 포함',
  original: 'StreamdownTextPrimitive, createCjkPlugin',
  packageName: '@assistant-ui/react-streamdown 0.3.26 · @streamdown/cjk 1.0.8',
  prompts: ['표로 정리해줘'],
  checks: [
    {
      title: '표, 코드, 목록을 꾸민다',
      steps: '"표로 정리해줘"를 보낸다.',
      async run(t) {
        await t.ask('표로 정리해줘');
        await t.idle();
        await t.expect('표가 3줄 3칸이다', () => `${t.all(`${md} tr`).length}줄 ${t.all(`${md} th`).length}칸`, (s) => s === '3줄 3칸');
        await t.expect('코드가 줄 그대로 보인다', () => t.text(`${md} .agent-code`), (s) => s.startsWith('const days = [3, 5];\nif') && s.includes("'<b>그대로</b>'"));
        await t.expect('코드 종류를 알린다', () => t.text('.agent-code-header'), (s) => s === 'ts');
        await t.expect('할 일 목록에 체크가 있다', () => t.all(`${md} input[type=checkbox]`).map((el) => (el as HTMLInputElement).checked).join(), (s) => s === 'true,false');
        await t.expect('기호가 남지 않는다', () => t.text(md), (s) => !/\*\*|\|---|```|^##/.test(s));
      },
    },
    {
      title: '한글을 바르게 읽는다',
      steps: '**"기획"**은 처럼 조사가 붙은 굵은 글씨와 "3~5일 … 7~9일"을 본다.',
      async run(t) {
        await t.ask('표로 정리해줘');
        await t.idle();
        await t.expect('굵은 글씨 두 개', () => t.text(`${md} :is(strong, [data-streamdown=strong])`), (s) => s === '"기획" | "개발"');
        await t.expect('취소선은 ~~외주~~에만', () => t.text(`${md} del`), (s) => s === '외주');
        await t.expect('물결표가 남는다', () => t.text(md), (s) => s.includes('3~5일') && s.includes('7~9일'));
      },
    },
    {
      title: '들어오는 중에도 기호가 드러나지 않는다',
      steps: '답이 들어오는 동안 굵은 글씨와 코드의 기호가 보이는지 지켜본다.',
      async run(t) {
        const seen: string[] = [];
        const watcher = new MutationObserver(() => {
          const now = t.text(md);
          if (/\*\*|```/.test(now)) seen.push(now.slice(-40));
        });
        watcher.observe(t.root, { childList: true, subtree: true, characterData: true });
        await t.ask('표로 정리해줘');
        await t.idle();
        watcher.disconnect();
        await t.expect('기호가 보인 적이 없다', () => seen.join(' / '), (s) => s === '');
      },
    },
    {
      title: '링크와 그림을 안전하게 다룬다',
      steps: '링크에 마우스를 올려 주소를 보고, 그림 자리를 본다.',
      async run(t) {
        await t.ask('표로 정리해줘');
        await t.idle();
        await t.expect('링크는 새 창으로 연다', () => t.all(`${md} a`).map((el) => `${el.textContent} ${el.title} ${(el as HTMLAnchorElement).target}`).join(' | '), (s) => s.startsWith('안내 https://example.com/guide _blank'));
        await t.expect('웹 그림을 불러오지 않는다', () => t.all(`${md} img`).length, (n) => n === 0);
        await t.expect('대신 링크로 보인다', () => t.all(`${md} a`).at(-1)?.textContent ?? '', (s) => s === '일정 그림');
      },
    },
    {
      title: '위험한 내용은 실행되지 않는다',
      steps: '답에 script, onerror, javascript: 주소를 넣어 본다.',
      async run(t) {
        // 가짜 에이전트는 받은 글을 답에 그대로 되돌려 준다
        await t.send('<script>window.hacked=1</script> <img src=x onerror="window.hacked=1"> [누르기](javascript:window.hacked=1)');
        await t.expect('답에 script, 그림, 누를 수 있는 주소가 없다', () => t.all(`${md} :is(script, img, a, [onerror])`).length, (n) => n === 0);
        await t.expect('나머지 글은 보인다', () => t.text(md), (s) => s.includes('대한 답변입니다'));
        await t.expect('아무것도 실행되지 않았다', () => 'hacked' in window, (v) => !v);
      },
    },
    {
      title: '복사하면 원래 글이 나온다',
      steps: '답이 끝난 뒤 대화에 담긴 글을 본다.',
      async run(t) {
        await t.ask('표로 정리해줘');
        await t.idle();
        const part = () => t.demo.conversation().getState().messages.at(-1)?.parts[0];
        await t.expect('기호까지 그대로다', () => { const p = part(); return p?.type === 'text' ? p.text : ''; }, (s) => s === MARKDOWN_ANSWER);
      },
    },
  ],
});
