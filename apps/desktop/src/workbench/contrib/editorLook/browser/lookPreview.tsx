import type { EditorServices } from 'editor-blocknote';
import { lazy, Suspense } from 'react';
import { HEADINGS, headingTab } from '../common/editorLook';

const MarkdownPreview = lazy(() => import('../../../../editor/browser/editors/markdownPreview'));

const NO_SERVICES: EditorServices = {};
const LEVELS = [1, 2, 3, 4, 5, 6];
const sample = (level: number) => `글자 크기와 자간, 줄 간격을 바꾸면 이 글이 바로 따라 바뀝니다. 줄 간격이 보이도록 한 줄을 넘게 적었습니다. ABC abc 0123

${'#'.repeat(level)} 제목${level}은 이렇게 보입니다

- [ ] **굵은 글씨**와 \`문장 안의 코드\`

\`\`\`js
const page = '코드 블록';
\`\`\`
`;

/** 실제 편집기로 그린 미리 보기. 고치면 바로 따라 바뀌고, 제목은 아래에서 고른 단계를 보인다 */
export function LookPreview({ tabs }: { tabs: Readonly<Record<string, string>> }) {
  const level = LEVELS.find((each) => headingTab(each) === tabs[HEADINGS]) ?? 1;
  return (
  <section className="app-look-preview" aria-label="미리 보기">
    <div>
      <Suspense fallback={null}>
        <MarkdownPreview key={level} text={sample(level)} part={null} services={NO_SERVICES} />
      </Suspense>
    </div>
  </section>
  );
}
