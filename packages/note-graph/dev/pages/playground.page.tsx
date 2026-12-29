import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useRef, useState } from 'react';
import { buildGraph, mountGraph, type GraphView } from '../../src/index';

const NAMES = ['글', '조사', '목차', '회의록', '인터뷰', '참고', '초안', '부록'];
const NODES = NAMES.map((id, index) => ({ id, label: id, group: index % 3 === 0 ? 'outline' : 'note' }));
const LINKS = [['글', '조사'], ['글', '목차'], ['조사', '인터뷰'], ['조사', '참고'], ['목차', '초안'], ['초안', '부록']].map(([from, to]) => ({ from: from!, to: to! }));

function Playground({ log }: { log: (message: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<GraphView>(null);
  const [current, setCurrent] = useState('글');
  const [isNear, setIsNear] = useState(false);
  useEffect(() => {
    const mounted = mountGraph(box.current!, { label: '문서 그래프', showLabels: true, onOpen: (id) => { log(`${id} 열기`); setCurrent(id); } });
    mounted.setColors({ text: '#111', muted: '#667', line: '#bbc', accent: '#36c', groups: { outline: '#c73' } });
    view.current = mounted;
    // 시험이 점의 자리를 물을 수 있게
    Object.assign(box.current!, { placeOf: mounted.placeOf });
    return () => mounted.dispose();
  }, [log]);
  useEffect(() => view.current!.setGraph(buildGraph({ nodes: NODES, links: LINKS, current, depth: isNear ? 1 : null })), [current, isNear]);
  return (
    <div className="db-pane">
      <div className="db-row">
        <Button size="sm" variant="outline" onClick={() => setIsNear(!isNear)}>{isNear ? '모두 보기' : '둘레만 보기'}</Button>
        <Button size="sm" variant="ghost" onClick={() => view.current!.reset()}>처음 자리로</Button>
        <output data-testid="current">{current}</output>
      </div>
      <div ref={box} data-testid="graph" style={{ height: 360 }} />
    </div>
  );
}
export default {
  group: '써 보기', order: 1, title: '문서 그래프', badge: 'live', exportPath: 'note-graph',
  description: '점을 누르면 그 문서가 가운데가 됩니다. 끌고, 휠로 키웁니다.',
  render: (log) => <Playground log={log} />,
} satisfies BookPage;
