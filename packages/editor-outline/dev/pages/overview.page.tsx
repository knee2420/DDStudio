import type { BookPage } from 'dev-book';
import type { ReactNode } from 'react';

const link = (slug: string, text: string) => <a href={`#/feature-${slug}`}>{text}</a>;

function Table({ title, head, rows }: { title: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <section>
      <h3>{title}</h3>
      <table className="db-spec-table">
        <thead><tr>{head.map((text) => <th key={text}>{text}</th>)}</tr></thead>
        <tbody>{rows.map((cells, i) => <tr key={i}>{cells.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </section>
  );
}

const Overview = () => (
  <>
    <Table
      title="기능 묶음"
      head={['묶음', '하는 일']}
      rows={[
        [link('writing', '글쓰기와 옮기기'), '쓰기, 나누기, 합치기, 들여쓰기, 끌어 옮기기, 되돌리기'],
        [link('fold-zoom', '접기와 안으로 들어가기'), '하위 숨기기, 불릿 하나를 한 쪽처럼 보기'],
        [link('types', '종류와 완료'), '제목, 할 일, 선택, 인용, 코드, 구분선'],
        [link('selection', '여러 개 고르기와 붙여 넣기'), '한꺼번에 바꾸기, 다른 앱의 목록 가져오기'],
        [link('links', '링크, 태그, 글자 모양'), '문서 링크, 자동완성, 굵게·강조'],
        [link('notes-files', '노트와 파일'), '부연 설명, 그림·PDF 붙이기'],
        [link('board', '보드로 보기'), '같은 불릿을 칸과 카드로'],
        [link('file-format', '파일 지키기'), '.outline 읽고 쓰기, 모르는 칸 지키기'],
        [link('agent', '에이전트가 고치기'), 'id로 짚어 한꺼번에 고치기'],
        [link('large', '큰 파일'), '보이는 줄만 그리기'],
        [link('diff', '아웃라인 비교'), '달라진 줄을 원래 모양 위에 표시하기'],
      ]}
    />
    <Table
      title="맡는 것과 맡지 않는 것"
      head={['역할', '맡는 곳']}
      rows={[
        ['불릿 편집 규칙, 되돌리기, 파일의 모양', <strong>editor-outline (React 없이도 씀)</strong>],
        ['편집 화면, 메뉴, 보드', <strong>editor-outline/react</strong>],
        ['디스크에 저장하고, 밖에서 바뀐 것을 알기', 'local-store, filesystem'],
        ['링크 열기, 문서 찾기, 파일 보관', '앱. host로 이어 준다'],
        ['예전 버전과 비교하기', 'version-control'],
        ['에이전트에게 도구로 쥐여 주기', 'agent-runtime과 앱'],
      ]}
    />
    <Table
      title="쓰는 패키지"
      head={['패키지', '맡는 일', '라이선스']}
      rows={[
        ['Gaeddong Outliner', '편집 규칙, 파일 형식, 화면의 원본. 옵시디언에 묶인 부분은 두고 왔다', '우리 것'],
        ['zustand 5.1.1', '화면 상태', 'MIT'],
        ['zod 4.6.7', '파일의 모양 확인', 'MIT'],
        ['@tanstack/react-virtual 3.15.4', '보이는 줄만 그리기', 'MIT'],
        ['design-kit', '메뉴, 확인창, 단추와 색', '우리 패키지'],
        ['lucide-react 1.95.0', '아이콘', 'ISC'],
      ]}
    />
  </>
);

export default {
  group: '소개',
  order: 0,
  title: '역할과 구성',
  badge: '먼저 읽기',
  exportPath: 'editor-outline',
  description: '아웃라인 편집기가 하는 일과 하지 않는 일, 기능마다 어디서 써 보는지 정리합니다.',
  render: () => <Overview />,
} satisfies BookPage;
