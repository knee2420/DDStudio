import type { BookPage } from 'dev-book';
import { Toggle, ToggleGroup } from 'design-kit/core/inputs/toggle';
import { useDeferredValue, useMemo, useState, useSyncExternalStore } from 'react';
import { createVersionControl } from '../../src/index';
import { ReviewView } from '../../src/react';
import { renderMarkdown, useBookTheme } from '../bookKit';
import { readBlocks } from '../documentBlocks';
import { csvAfter, csvBefore, workspaceAfter, workspaceBefore } from '../samples';

const vc = createVersionControl(undefined, { readBlocks });
const LETTER = '첫 문단은 배경을 설명한다. 이어지는 문장도 같은 문단에 있다.\n\n둘째 문단은 목표를 적는다.\n\n셋째 문단은 일정을 다룬다.\n';
const pair = (path: string) => [path, workspaceBefore[path] as string, workspaceAfter[path] as string] as const;
const CASES: Record<string, readonly [path: string, before: string, after: string]> = {
  '긴 문서': pair('기획/제품 요구사항.md'),
  '문단 순서': ['글.md', LETTER, '셋째 문단은 일정을 다룬다.\n\n첫 문단은 배경을 설명한다. 이어지는 문장도 같은 문단에 있다.\n\n둘째 문단은 목표를 적는다.\n'],
  '문단 나누기': ['글.md', LETTER, LETTER.replace('설명한다. ', '설명한다.\n\n')],
  '줄바꿈 방식만': ['글.md', LETTER, LETTER.replaceAll('\n', '\r\n')],
  아웃라인: pair('기획/첫 화면.outline'),
  JSON: pair('개발/설정.json'),
  CSV: ['담당표.csv', csvBefore, csvAfter],
  코드: pair('개발/release.ts'),
  '공백만 바뀜': ['코드.ts', 'if (a) {\nreturn 1;\n}\nconst b = 2;\n', 'if (a) {\n    return 1;\n}\nconst b = 3;\n'],
};

function PlaygroundDemo() {
  const theme = useBookTheme();
  const [name, setName] = useState('긴 문서');
  const [texts, setTexts] = useState([CASES[name]![1], CASES[name]![2]] as const);
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const path = CASES[name]![0];
  const [before, after] = useDeferredValue(texts);
  const session = useMemo(() => vc.review([{ path, content: before }], [{ path, content: after }], { ignoreWhitespace }), [path, before, after, ignoreWhitespace]);
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const rejected = new Set([...(state.decisions.get(path) ?? [])].filter(([, decision]) => decision === 'rejected').map(([id]) => id));
  const crlf = [before, after].map((text) => text.includes('\r\n'));
  // 글상자는 줄바꿈을 \n으로 바꾸므로 원래 방식으로 되돌려 둔다
  const box = (side: 0 | 1) => (
    <label className="db-pane">
      <strong>{side ? '후' : '전'}{crlf[side] && ' (CRLF)'}</strong>
      <textarea className="db-textarea" aria-label={side ? '후' : '전'} value={texts[side]} onChange={(event) => {
        const text = crlf[side] ? event.target.value.replaceAll('\n', '\r\n') : event.target.value;
        setTexts(side ? [texts[0], text] : [text, texts[1]]);
      }} />
    </label>
  );
  return (
    <>
      <div className="db-row">
        <ToggleGroup value={[name]} onValueChange={([next]) => {
          if (!next) return;
          setName(next);
          setTexts([CASES[next]![1], CASES[next]![2]]);
        }} aria-label="보기">
          {Object.keys(CASES).map((key) => <Toggle key={key} value={key}>{key}</Toggle>)}
        </ToggleGroup>
        <Toggle pressed={ignoreWhitespace} onPressedChange={setIgnoreWhitespace}>공백 무시</Toggle>
      </div>
      <div className="db-compare">
        {box(0)}
        {box(1)}
      </div>
      <div className="vc-demo">
        <ReviewView session={session} renderMarkdown={renderMarkdown} theme={theme} />
      </div>
      <div className="db-pane">
        <strong>거절한 것을 되돌린 최종 내용</strong>
        <pre className="db-pre db-pre-tall" aria-label="최종 내용">{state.files[0] ? (state.files[0].compose(rejected) as string) : after}</pre>
      </div>
    </>
  );
}

export default {
  group: '검토',
  order: 4,
  title: '직접 고쳐 보기',
  badge: '종류별',
  exportPath: 'version-control/react',
  description: '전과 후를 마음대로 고치면 바로 다시 견줍니다. 변경을 거절하면 맨 아래 최종 내용이 어떻게 되는지 볼 수 있습니다.',
  render: () => <PlaygroundDemo />,
} satisfies BookPage;
