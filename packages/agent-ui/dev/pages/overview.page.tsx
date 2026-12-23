import type { BookPage } from 'dev-book';
import type { ReactNode } from 'react';
import '../dev.css';

const link = (slug: string, text: string) => <a href={`#/feature-${slug}`}>{text}</a>;

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <table className="db-spec-table ad-table">
      <thead><tr>{head.map((text) => <th key={text}>{text}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
    </table>
  );
}

const Overview = () => (
  <>
    <section className="ad-section">
      <h3>쓰는 패키지</h3>
      <Table
        head={['패키지', '맡는 일', '라이선스']}
        rows={[
          ['@assistant-ui/react 0.15.45', '대화 화면의 뼈대와 동작. 디자인은 없음. 0.x라 자주 바뀌므로 src/ui 안에서만 씀', 'MIT'],
          ['@assistant-ui/react-streamdown 0.3.26', '답변의 Markdown(표·코드·목록)을 들어오는 중에도 모양을 맞춰 보이기. 안에서 streamdown을 씀', 'MIT (streamdown은 Apache-2.0)'],
          ['@streamdown/cjk 1.0.8', '한글 조사가 붙은 굵은 글씨와 물결표를 바르게 읽기', 'Apache-2.0'],
          ['design-kit', '단추, 배지, 확인창과 색·글꼴·간격', '우리 패키지'],
          ['lucide-react 1.95.0', '아이콘', 'ISC'],
        ]}
      />
    </section>
    <section className="ad-section">
      <h3>기능 묶음</h3>
      <Table
        head={['묶음', '하는 일', '쓰는 이름']}
        rows={[
          [link('thread', 'Thread'), '메시지 목록과 자동 스크롤', 'AgentThread'],
          [link('message', 'Message'), '글, 도구, 파일, 인용, 실패', 'AgentThread에 포함'],
          [link('markdown', 'Markdown'), '답변의 표, 코드, 목록, 링크', 'AgentThread에 포함'],
          [link('composer', 'Composer'), '쓰기, 보내기, / 명령, @ 언급, 받아쓰기', 'commands · mentions · dictation'],
          [link('action-bar', 'ActionBar'), '복사, 고치기, 다시 만들기, 평가, 읽기, 내보내기', 'onFeedback · speech'],
          [link('branch-picker', 'BranchPicker'), '다시 만든 답 사이를 오가기', 'regenerate · edit · showBranch'],
          [link('thread-list', 'ThreadList'), '여러 대화를 동시에', 'createConversationList · ConversationListPanel'],
          [link('chain-of-thought', 'ChainOfThought'), '생각한 과정 접고 펴기', 'reasoning 이벤트'],
          [link('selection-toolbar', 'SelectionToolbar'), '고른 글을 인용해 묻기', 'quote'],
          [link('attachment', 'Attachment'), '파일 함께 보내기', 'attachments · maxAttachmentBytes'],
          [link('suggestion', 'Suggestion'), '추천 질문', 'suggestions'],
          [link('queue', 'Queue'), '실행 중에 보낸 것 줄 세우기', 'submit · sendQueuedNow'],
          [link('assistant-modal', 'AssistantModal'), '구석에 뜨는 대화창', 'AgentModal'],
          [link('runtime', 'Runtime'), '화면과 에이전트 잇기', 'createConversation · AgentUiProvider'],
        ]}
      />
    </section>
    <section className="ad-section">
      <h3>맡는 것과 맡지 않는 것</h3>
      <Table
        head={['역할', '맡는 곳']}
        rows={[
          ['대화를 보여 주고 사용자의 명령을 전하기', <strong>agent-ui</strong>],
          ['대화의 갈래, 대기 줄, 승인 기다림', <strong>agent-ui (src/headless, 화면 없이도 씀)</strong>],
          ['에이전트를 실행하고 도구를 쓰게 하기', 'agent-runtime'],
          ['CLI 프로그램을 띄우고 끝내기', 'process-host'],
          ['대화를 디스크에 저장하기', 'local-store'],
          ['위의 것들을 서로 잇기', '앱(apps/desktop). 아직 연결하지 않음'],
        ]}
      />
    </section>
  </>
);

export default {
  group: '소개',
  order: 0,
  title: '역할과 구성',
  badge: '먼저 읽기',
  exportPath: 'agent-ui',
  description: '어떤 패키지로 무엇을 하는지, 기능마다 어디서 써 보는지 정리합니다.',
  render: () => <Overview />,
} satisfies BookPage;
