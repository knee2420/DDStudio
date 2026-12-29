import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createInlineCompletion, type CompletionPlace } from '../../src/index';

const LINES = [' 그래서 다음 달에는 시험 판매부터 시작한다.', ' 이는 지난해 같은 때보다 12% 늘어난 값이다.'];
const LABEL = { idle: '쉬는 중', waiting: '멈추기를 기다림', asking: '부탁하는 중', shown: '보이는 중', failed: '실패' } as const;

/** 글상자 하나. 모델 대신 정해 둔 글을 준다 */
function Playground({ log }: { log: (message: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('봄 매출이 조금 늘었다.');
  const [ghost, setGhost] = useState<string | null>(null);
  const count = useRef(0);
  const completion = useMemo(
    () =>
      createInlineCompletion({
        async request(_place, { instruction }) {
          log(`부탁 ${(count.current += 1)}번째${instruction ? ` · ${instruction}` : ''}`);
          await new Promise((resolve) => setTimeout(resolve, 300));
          return instruction ? ' 다음 달부터 시험 판매.' : LINES[count.current % LINES.length]!;
        },
        show: setGhost,
      }),
    [log],
  );
  useEffect(() => () => completion.dispose(), [completion]);
  const state = useSyncExternalStore(completion.subscribe, completion.getState);
  const place = (): CompletionPlace => {
    const { value, selectionStart } = area.current!;
    const [before, after] = [value.slice(0, selectionStart), value.slice(selectionStart)];
    return { before, after, blockBefore: before.split('\n').at(-1)!, blockAfter: after.split('\n')[0]! };
  };
  const accept = () => {
    if (ghost === null) return;
    setText(text + ghost);
    completion.accepted();
  };
  return (
    <div className="db-pane">
      <textarea ref={area} aria-label="글" rows={4} value={text} style={{ width: '100%' }}
        onChange={(event) => { setText(event.target.value); completion.moved((event.nativeEvent as InputEvent).isComposing ? null : place()); }}
        onKeyDown={(event) => { if (event.key === 'Tab' && ghost !== null) { event.preventDefault(); accept(); } if (event.key === 'Escape') completion.dismissed(); }} />
      <p>제안: <span data-testid="ghost" style={{ opacity: 0.55 }}>{ghost ?? '없음'}</span></p>
      <p>형편: <span data-testid="state">{LABEL[state.status]}</span></p>
      <div className="db-row">
        <Button size="sm" variant="primary" onClick={() => void completion.ask(place())}>지금 부탁하기</Button>
        <Button size="sm" variant="outline" onClick={accept}>수락</Button>
        <Button size="sm" variant="outline" onClick={() => void completion.ask(place(), '더 간결하게')}>더 간결하게</Button>
        <Button size="sm" variant="ghost" onClick={() => completion.dismissed()}>버리기</Button>
      </div>
    </div>
  );
}

export default {
  group: '써 보기',
  order: 1,
  title: '회색 제안',
  badge: 'live',
  exportPath: 'inline-completion',
  description: '글을 치다 멈추면 부탁합니다. 같은 글자를 치면 줄어들고, 다르게 치면 새로 부탁합니다.',
  spec: [
    { name: 'createInlineCompletion', type: '({ request, show, auto?, delayMs? }) => InlineCompletion', description: '언제 부탁하고 버릴지 정한다' },
    { name: 'moved', type: '(place | null) => void', description: '글이나 커서가 바뀔 때마다 부른다' },
    { name: 'ask', type: '(place, instruction?) => Promise<void>', description: '지금 부탁하거나, 보이는 제안을 다듬는다' },
    { name: 'cleanCompletion', type: '(answer, place) => string', description: '되풀이한 글과 울타리를 뺀다' },
  ],
  render: (log) => <Playground log={log} />,
} satisfies BookPage;
