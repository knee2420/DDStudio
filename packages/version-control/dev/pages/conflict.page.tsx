import type { BookPage } from 'dev-book';
import { Toggle, ToggleGroup } from 'design-kit/core/inputs/toggle';
import { useMemo, useState } from 'react';
import { createVersionControl } from '../../src/index';
import { readBlocks } from '../documentBlocks';
import { MergeView } from '../../src/react';

const vc = createVersionControl(undefined, { readBlocks });
const NOTE = '# 출시 계획\n\n목표일은 2월이다.\n\n## 할 일\n\n- 서명\n- 도움말\n\n## 담당\n\n하늘이 맡는다.\n';
const SAMPLES = {
  '같은 문장': { path: '출시 계획.md', base: NOTE, local: NOTE.replace('2월이다', '2월 3일이다').replace('하늘이', '지니가'), external: NOTE.replace('2월이다', '2월 첫 주다').replace('- 도움말', '- 도움말 초안과 검수') },
  '지운 곳을 고침': { path: '출시 계획.md', base: NOTE, local: NOTE.replace('- 서명\n- 도움말\n', ''), external: NOTE.replace('- 서명', '- 윈도우와 맥 서명') },
  '합치면 깨지는 JSON': { path: '설정.json', base: '{\n  "크기": 15\n}\n', local: '{\n  "크기": 15,\n  "줄 간격": 1.7\n}\n', external: '{\n  "크기": 15,\n  "맞춤법": true\n}\n' },
  '저절로 합쳐짐': { path: '출시 계획.md', base: NOTE, local: NOTE.replace('하늘이', '지니가'), external: NOTE.replace('2월이다', '2월 3일이다') },
};

function ConflictDemo({ log }: { log: (message: string) => void }) {
  const [name, setName] = useState<keyof typeof SAMPLES>('같은 문장');
  const [text, setText] = useState<string | null>(null);
  const { path, base, local, external } = SAMPLES[name];
  const merge = useMemo(() => vc.merge(path, base, local, external), [path, base, local, external]);
  const result = merge.text ?? text;
  return (
    <>
      <ToggleGroup value={[name]} onValueChange={([next]) => {
        if (!next) return;
        setName(next as typeof name);
        setText(null);
      }} aria-label="상황">
        {Object.keys(SAMPLES).map((key) => <Toggle key={key} value={key}>{key}</Toggle>)}
      </ToggleGroup>
      <MergeView key={name} merge={merge} labels={{ local: '내 글', external: '에이전트 글' }} onChange={(next) => {
        setText(next);
        if (next !== null) log('충돌을 모두 정했습니다');
      }} />
      <div className="db-pane">
        <strong>저장할 내용</strong>
        <pre className="db-pre db-pre-tall" aria-label="저장할 내용">{result ?? '아직 정하지 않은 충돌이 있습니다'}</pre>
      </div>
    </>
  );
}

export default {
  group: '검토',
  order: 2,
  title: '충돌 해결',
  badge: '3방향 병합',
  exportPath: 'version-control/react',
  description: '같은 글에서 나와 에이전트가 따로 고친 경우입니다. 겹치지 않는 곳은 저절로 합쳐지고, 겹친 곳만 한쪽을 고르거나 직접 씁니다.',
  spec: [
    { name: 'merge', type: 'MergeResult', description: 'vc.merge(path, base, local, external)' },
    { name: 'labels', type: '{ local, external }', description: '두 쪽을 부르는 이름' },
    { name: 'onChange', type: '(text | null) => void', description: '남은 충돌이 있거나 JSON이 깨지면 null' },
  ],
  render: (log) => <ConflictDemo log={log} />,
} satisfies BookPage;
