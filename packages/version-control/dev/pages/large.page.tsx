import type { BookPage } from 'dev-book';
import { useMemo } from 'react';
import { createVersionControl, type WorkspaceFile } from '../../src/index';
import { ReviewView } from '../../src/react';
import { renderMarkdown, useBookTheme } from '../bookKit';
import { readBlocks } from '../documentBlocks';

const paragraphs = Array.from({ length: 3000 }, (_, i) => (i % 50 === 0 ? `## ${i / 50 + 1}장` : `${i}번째 문단입니다. 긴 문서에서도 바뀐 곳만 빨리 찾아야 합니다.`));
const small = (i: number) => `# 문서 ${i}\n\n짧은 문서 ${i}의 첫 문단입니다.\n\n둘째 문단입니다.\n`;
const files = (changed: boolean): WorkspaceFile[] => [
  { path: '긴 문서.md', content: paragraphs.map((text, i) => (changed && i % 20 === 7 ? text.replace('빨리', '바로') : text)).join('\n\n') },
  ...Array.from({ length: 1000 }, (_, i) => ({ path: `문서/${String(i).padStart(4, '0')}.md`, content: changed && i % 4 === 0 ? small(i).replace('첫 문단', '고친 문단') : small(i) })),
];

function LargeDemo() {
  const theme = useBookTheme();
  const { session, took } = useMemo(() => {
    const [before, after] = [files(false), files(true)];
    const start = performance.now();
    return { session: createVersionControl(undefined, { readBlocks }).review(before, after), took: Math.round(performance.now() - start) };
  }, []);
  return (
    <>
      <p className="db-description">파일 1,001개, 문단 3,000개짜리 문서를 견주는 데 {took}ms 걸렸습니다.</p>
      <div className="vc-demo">
        <ReviewView session={session} renderMarkdown={renderMarkdown} theme={theme} />
      </div>
    </>
  );
}

export default {
  group: '검토',
  order: 5,
  title: '큰 변경',
  badge: '파일 251개',
  exportPath: 'version-control/react',
  description: '많은 파일과 긴 문서를 한꺼번에 고친 경우입니다. 그대로인 곳은 접고, 화면에 보이는 문단만 문서 모양으로 그립니다.',
  render: () => <LargeDemo />,
} satisfies BookPage;
