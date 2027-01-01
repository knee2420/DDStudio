import { AgentThread, ConversationListPanel } from '../../src/react';
import { featurePage } from '../featurePage';

export default featurePage({
  order: 6,
  title: 'ThreadList',
  does: '실행 대시보드형 세션 목록입니다. 다른 대화를 보는 동안에도 에이전트는 계속 일하며, 실행 중(4점)·승인 대기·완료 미확인(●)·고정·검색·보관을 지원합니다.',
  cannot: '디스크에 저장하지 않습니다. 저장은 local-store가 하고 앱이 이어야 합니다. 대화를 옮기면 쓰다 만 글은 남지 않습니다.',
  ours: 'createConversationList · ConversationListPanel · ConversationMenu',
  original: 'ThreadListPrimitive · ThreadListItemPrimitive',
  prompts: ['안녕', '기획서 수정해줘', '길게 써줘'],
  multiple: true,
  view: (_, composer) => (
    <>
      <AgentThread {...composer} />
      <ConversationListPanel />
    </>
  ),
  checks: [
    {
      title: '다른 대화를 봐도 하던 일이 계속된다',
      steps: '"기획서 수정해줘"를 보내고 「새 대화」를 누른 뒤, 목록에서 다시 연다.',
      async run(t) {
        await t.ask('기획서 수정해줘');
        await t.click('새 대화');
        await t.expect('빈 대화가 열린다', () => t.text('.agent-empty p'), Boolean);
        await t.expect('목록에 승인 대기가 뜬다', () => t.text('.agent-list-item'), (s) => /기획서 수정해줘.*승인 대기/.test(s));
        await t.act('목록에서 「기획서 수정해줘」 열기', () => t.all('.agent-list-trigger').find((el) => el.textContent.includes('기획서')), (el) => el.click());
        await t.click('한 번 허용');
        await t.expect('이어서 끝낸다', () => t.text('.agent-text'), (s) => s.includes('제목을 바꿨습니다'));
      },
    },
    {
      title: '더 보기 메뉴로 이름을 바꾸고 보관했다가 꺼낸다',
      steps: '더 보기(⋮) → 이름 바꾸기 후 「보관」을 누른다. 보관함을 펼쳐 다시 꺼낸다.',
      async run(t) {
        await t.ask('안녕');
        await t.idle();
        await t.click('더 보기');
        await t.click('이름 바꾸기');
        await t.type('첫 대화', '이름 바꾸기');
        await t.press('Enter', '이름 바꾸기');
        await t.expect('이름이 바뀐다', () => t.text('.agent-list-title'), (s) => s === '첫 대화');
        await t.click('보관');
        await t.act('보관함 펼치기', () => t.all('.agent-list-archived [aria-expanded]')[0], (el) => (el as HTMLElement).click());
        await t.expect('보관함으로 간다', () => t.text('.agent-list .agent-list-archived .agent-list-title'), (s) => s === '첫 대화');
        await t.click('보관함에서 꺼내기');
        await t.expect('목록으로 돌아온다', () => t.demo.list!.getState().items.filter((i) => !i.archived).length, (n) => n === 2);
      },
    },
    {
      title: '지우기 전에 묻는다',
      steps: '더 보기(⋮) → 지우기를 눌러 「취소」, 다시 눌러 「지우기」를 고른다.',
      async run(t) {
        await t.ask('안녕');
        await t.idle();
        const titles = () => t.text('.agent-list-title');
        await t.click('더 보기');
        await t.click('지우기');
        await t.expect('확인창이 뜬다', () => t.text('[role=alertdialog]'), (s) => s.includes('되돌릴 수 없습니다'));
        await t.click('취소');
        await t.expect('취소하면 남는다', titles, (s) => s === '안녕');
        await t.expect('확인창이 닫힌다', () => t.all('[role=alertdialog]').length, (n) => n === 0);
        await t.click('더 보기');
        await t.click('지우기');
        await t.expect('다시 뜬다', () => t.all('[role=alertdialog]').length, (n) => n === 1);
        await t.click('지우기');
        await t.expect('지워지고 빈 대화가 열린다', titles, (s) => s === '새 대화');
      },
    },
    {
      title: '상단 고정과 안 읽음 표시(●)를 토글한다',
      steps: '더 보기(⋮)에서 「안 읽음으로 표시」와 「상단 고정」을 누른다.',
      async run(t) {
        await t.ask('안녕');
        await t.idle();
        await t.click('더 보기');
        await t.click('안 읽음으로 표시');
        await t.expect('파란 미확인 점이 뜬다', () => t.all('.agent-unread-dot').length, (n) => n === 1);
        await t.click('더 보기');
        await t.click('상단 고정');
        await t.expect('고정 아이콘이 뜬다', () => t.all('.agent-list-pin-icon').length, (n) => n === 1);
      },
    },
  ],
});
