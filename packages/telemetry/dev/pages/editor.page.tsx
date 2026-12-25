import type { BookPage } from 'dev-book';
import { lazy, Suspense } from 'react';

// 편집기의 코드와 CSS는 이 페이지를 열 때만 불러온다
const EditorBench = lazy(() => import('../editor/EditorBench').then(({ EditorBench }) => ({ default: EditorBench })));

export default {
  group: '써 보기',
  order: 3,
  title: '편집기 재기',
  badge: 'live',
  exportPath: 'editor-blocknote/react',
  description: '블록 편집기로 문서를 열고 글자를 넣으며, 어디에서 시간이 드는지 문서 길이별로 잽니다. 개발 서버에서 재므로 완성된 앱보다 느립니다. 숫자 하나보다 어느 일이 큰 몫인지, 길어질 때 얼마나 늘어나는지를 봅니다.',
  spec: [
    { name: 'EditorView measure', type: '(name, work) => work()', description: '편집기가 안에서 하는 일을 감싸 부른다. 편집기는 telemetry를 모른다' },
    { name: 'untilPainted', type: '() => Promise<void>', description: '바꾼 것이 화면에 그려질 때까지 기다린다 (telemetry/browser)' },
    { name: 'Profiler', type: 'React', description: '화면의 부분마다 React가 다시 그린 횟수와 시간' },
  ],
  render: (log) => <Suspense fallback={<p role="status">편집기를 불러오는 중…</p>}><EditorBench log={log} /></Suspense>,
} satisfies BookPage;
