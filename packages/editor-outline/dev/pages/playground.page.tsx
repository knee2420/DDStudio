import type { BookPage } from 'dev-book';
import { useState } from 'react';
import { createOutlineEditorStore, createOutlineModel } from '../../src/index';
import { b, OutlineWithFile, outlineOf } from '../outlineDemo';

const sample = () =>
  outlineOf(
    '새 앱 기획',
    b('목표', [b('기록과 실행을 **한 곳**에서'), b('자료: [[시장 조사]] #기획')], { nodeType: 'h2' }),
    b('할 일', [b('화면 그리기', [], { nodeType: 'todo', isCompleted: true, completedAt: 1 }), b('첫 시험판', [b('저장'), b('되돌리기')], { nodeType: 'todo', note: '설 연휴 전까지' })], { nodeType: 'h2' }),
    b('이름 후보', [b('도도', [], { nodeType: 'choice', isCompleted: true }), b('두루', [], { nodeType: 'choice' })], { nodeType: 'h3' }),
    b('구분', [], { nodeType: 'divider' }),
    b('작게 시작해서 자주 고친다', [], { nodeType: 'quote' }),
    b('pnpm dev', [], { nodeType: 'code' }),
    b('진행', [b('예정', [b('배포')]), b('하는 중', [b('편집기')])], { viewMode: 'board' }),
  );

function Playground({ log }: { log: (message: string) => void }) {
  const [demo] = useState(() => {
    const model = createOutlineModel(sample());
    return {
      model,
      store: createOutlineEditorStore(model),
      host: {
        openLink: (target: string) => log(`열기: ${target}`),
        copyNodeLink: (id: string) => log(`주소 복사: ${id}`),
        exportText: (name: string, text: string) => log(`내보내기: ${name} (${text.length}자)`),
        findLinks: (query: string) => ['시장 조사', '회의록', '로드맵'].filter((name) => name.includes(query)).map((name) => ({ target: name, label: name })),
      },
    };
  });
  return <OutlineWithFile demo={demo} />;
}

export default {
  group: '소개',
  order: 1,
  title: '마음대로 써 보기',
  badge: '전체 화면',
  exportPath: 'editor-outline/react',
  description: '모든 종류가 들어 있는 견본입니다. 고치면 오른쪽 파일 내용이 바로 바뀝니다.',
  render: (log) => <Playground log={log} />,
} satisfies BookPage;
