import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Stage } from '../../src/index';
import { Demo, DemoView, pause, type Context } from '../demo';

const slow = (name: string, more: Partial<Stage<Context>> = {}): Stage<Context> =>
  ({ name, run: async ({ log }: Context, { signal }: { signal: AbortSignal }) => { await pause(500, signal); log.push(name); }, ...more }) as Stage<Context>;

function Playground({ log }: { log: (message: string) => void }) {
  const broken = useRef(false);
  const [isBroken, setBroken] = useState(false);
  const [remove, setRemove] = useState<(() => void) | null>(null);
  const demo = useMemo(
    () =>
      new Demo([
        { name: '잠그기', wrap: async ({ log: did }, next) => { did.push('잠금'); try { await next(); } finally { did.push('잠금 풂'); } } },
        slow('파일 읽기'),
        { name: '블록으로 바꾸기', run: async ({ log: did }, { signal }) => { await pause(500, signal); if (broken.current) throw new Error('읽을 수 없는 문단'); did.push('블록으로 바꾸기'); } },
        slow('화면에 그리기'),
      ]),
    [],
  );
  useEffect(() => demo.cancel, [demo]);
  const toggle = () => {
    if (remove) {
      remove();
      return setRemove(null);
    }
    const take = demo.insert(slow('속성 읽기', { after: '파일 읽기' }));
    setRemove(() => take);
    log('「파일 읽기」 뒤에 끼웠습니다');
  };
  return (
    <>
      <div className="db-row">
        <Button size="sm" variant="primary" onClick={() => void demo.run()}>돌리기</Button>
        <Button size="sm" variant="outline" onClick={demo.cancel}>취소</Button>
        <Button size="sm" variant="outline" onClick={() => demo.resume()}>실패한 단계부터 다시</Button>
        <Button size="sm" variant="ghost" aria-pressed={isBroken} onClick={() => { broken.current = !isBroken; setBroken(!isBroken); }}>{isBroken ? '고장 고치기' : '고장 내기'}</Button>
        <Button size="sm" variant="ghost" onClick={toggle}>{remove ? '「속성 읽기」 빼기' : '「속성 읽기」 끼우기'}</Button>
      </div>
      <DemoView demo={demo} />
    </>
  );
}

export default {
  group: '써 보기',
  order: 1,
  title: '문서 열기 흐름',
  badge: 'live',
  exportPath: 'pipeline',
  description: '단계를 끼우고, 고장 내고, 실패한 곳부터 다시 돌려 봅니다.',
  spec: [
    { name: 'createPipeline', type: '({ name, stages?, required?, handle?, around? }) => Pipeline', description: '이름 있는 단계의 줄을 만든다' },
    { name: 'use', type: '(stage) => () => void', description: '단계를 더한다. before와 after로 자리를 정한다. 돌려준 함수로 뺀다' },
    { name: 'around', type: '(around) => () => void', description: '모든 단계를 감싼다. telemetry가 여기에 들어간다' },
    { name: 'run', type: '(context, { signal, from, handle, origin }) => Promise<Outcome>', description: '던지지 않고 done, denied, stopped, failed, cancelled 가운데 하나를 돌려준다' },
    { name: 'runOrThrow', type: '(context, options) => Promise<response>', description: '실패는 원래 오류 그대로, 막힌 것은 DeniedError로 던진다' },
    { name: 'stages', type: '() => StageDescription[]', description: '실제로 도는 순서' },
  ],
  render: (log) => <Playground log={log} />,
} satisfies BookPage;
