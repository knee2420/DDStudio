import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { addHeading, moveHeading, readHeadings, removeHeading, shiftHeading } from '../../src/index';

/** 목차의 단추로 고치면 문서의 본문까지 함께 움직인다 */
function Playground() {
  const [text, setText] = useState('# 배경\n\n관람객이 늘었다.\n\n## 자료\n\n- 조사 1\n\n# 결론\n\n더 넓어야 한다.\n');
  const headings = readHeadings(text);
  return (
    <div className="db-pane">
      <ul aria-label="목차">
        {headings.map(({ id, level, title }) => {
          const before = headings.filter((heading) => heading.level === level && heading.start < headings.find((each) => each.id === id)!.start).at(-1);
          return (
            <li key={id} style={{ marginLeft: (level - 1) * 16 }}>
              {title}{' '}
              <Button size="sm" variant="ghost" aria-label={`${title} 위로`} disabled={!before} onClick={() => setText(moveHeading(text, id, { to: before!.id, where: 'before' }).markdown)}>↑</Button>
              <Button size="sm" variant="ghost" aria-label={`${title} 깊게`} onClick={() => setText(shiftHeading(text, id, 1).markdown)}>→</Button>
              <Button size="sm" variant="ghost" aria-label={`${title} 얕게`} onClick={() => setText(shiftHeading(text, id, -1).markdown)}>←</Button>
              <Button size="sm" variant="ghost" aria-label={`${title} 아래에 더하기`} onClick={() => setText(addHeading(text, '새 제목', { to: id, where: 'inside' }).markdown)}>+</Button>
              <Button size="sm" variant="ghost" aria-label={`${title} 지우기`} onClick={() => setText(removeHeading(text, id).markdown)}>✕</Button>
            </li>
          );
        })}
      </ul>
      <textarea aria-label="문서" rows={14} value={text} onChange={(event) => setText(event.target.value)} />
    </div>
  );
}
export default {
  group: '써 보기', order: 1, title: '목차로 문서 고치기', badge: 'live', exportPath: 'scaffold-sync',
  description: '목차에서 옮기면 본문이 함께 갑니다.',
  render: () => <Playground />,
} satisfies BookPage;
