import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Toggle, ToggleGroup } from 'design-kit/core/inputs/toggle';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { createVersionControl, type FileContent, type VersionControl } from '../../src/index';
import { ReviewView } from '../../src/react';
import { renderMarkdown, useBookTheme } from '../bookKit';
import { readBlocks } from '../documentBlocks';
import { envFormat, envView } from '../envFormat';
import { csvAfter, csvBefore, workspaceAfter, workspaceBefore } from '../samples';

type Sample = readonly [path: string, before: FileContent, after: FileContent];
const pair = (path: string): Sample => [path, workspaceBefore[path]!, workspaceAfter[path]!];
const ENV: Sample = ['앱.env', '주소=localhost\n포트=3000\n기록=켬\n', '주소=localhost\n포트=4000\n언어=한국어\n'];
const SAMPLES: Record<string, Sample> = {
  CSV: ['담당표.csv', csvBefore, csvAfter],
  'CSV (칸 수가 어긋남)': ['담당표.csv', csvBefore, csvAfter.replace('하늘,기획,12,', '하늘,기획,12')],
  문서: pair('개발/구조.md'),
  아웃라인: pair('기획/첫 화면.outline'),
  JSON: pair('개발/설정.json'),
  코드: pair('개발/release.ts'),
  그림: pair('그림/흐름.png'),
  '.env (앱이 더함)': ENV,
};
const NAMES: Record<string, string> = { document: '문서', text: '글', outline: '아웃라인', json: 'JSON', csv: 'CSV', binary: '통째', env: '.env' };
const ADDED = { none: '넣지 않음', engine: '비교만 넣음', both: '비교와 화면을 넣음' };

const plain = createVersionControl(undefined, { readBlocks });
const extended = createVersionControl(undefined, { formats: [envFormat], readBlocks });
const reviewOf = (vc: VersionControl, [path, before, after]: Sample) => vc.review([{ path, content: before }], [{ path, content: after }]).getState().files[0]!;
const handlerOf = (vc: VersionControl, sample: Sample) => NAMES[reviewOf(vc, sample).body.type]!;

/** 이름, 기대, 실제로 해 보는 일 */
const CHECKS: ReadonlyArray<readonly [title: string, expected: string, run: () => string]> = [
  ['CSV는 CSV 형식이 맡는다', 'CSV', () => handlerOf(plain, SAMPLES.CSV!)],
  ['칸 수가 어긋난 CSV는 글로 넘어간다', '글', () => handlerOf(plain, SAMPLES['CSV (칸 수가 어긋남)']!)],
  ['확장자가 .json이어도 모양이 아웃라인이면 아웃라인이 맡는다', '아웃라인', () => handlerOf(plain, ['목차.json', ...SAMPLES.아웃라인!.slice(1)] as unknown as Sample)],
  ['손으로 줄을 맞춘 JSON은 모양을 지키려고 글로 넘어간다', '글', () => handlerOf(plain, ['a.json', '{ "a": 1,\n  "b": 1 }\n', '{ "a": 1,\n  "b": 2 }\n'])],
  ['그림은 통째로 정한다', '통째', () => handlerOf(plain, SAMPLES.그림!)],
  ['모르는 형식은 글로 견준다', '글', () => handlerOf(plain, ENV)],
  ['앱이 넣은 형식이 먼저 맡는다', '.env', () => handlerOf(extended, ENV)],
  ['앱이 넣은 형식도 하나만 거절할 수 있다', '주소=localhost 포트=3000 언어=한국어', () => (reviewOf(extended, ENV).compose(new Set(['env:포트'])) as string).trim().replaceAll('\n', ' ')],
  ['CSV에서 열 하나만 거절하면 그 열만 빠진다', '이름,역할,시간', () => {
    const review = reviewOf(plain, SAMPLES.CSV!);
    return (review.compose(new Set(review.changes.filter((change) => change.target === 'column').map((change) => change.id))) as string).split('\n')[0]!;
  }],
  ['합친 결과의 칸 수가 어긋나면 저장을 막는다', '막음', () => (plain.merge('담당표.csv', csvBefore, csvBefore, csvBefore).isValid('이름,역할\n하늘\n') ? '허용' : '막음')],
  ['같은 이름을 두 번 넣으면 알려 준다', '같은 이름의 형식이 두 번 등록되었습니다: env', () => {
    try {
      createVersionControl(undefined, { formats: [envFormat, envFormat] });
      return '오류 없음';
    } catch (error) {
      return (error as Error).message;
    }
  }],
];

function Checks({ log }: { log: (message: string) => void }) {
  const [results, setResults] = useState<Record<string, string>>({});
  const run = (checks: typeof CHECKS) => {
    const next: Record<string, string> = {};
    for (const [title, expected, work] of checks) {
      try {
        next[title] = work();
      } catch (error) {
        next[title] = `오류: ${(error as Error).message}`;
      }
      log(`${next[title] === expected ? '통과' : '실패'}: ${title}`);
    }
    setResults((previous) => ({ ...previous, ...next }));
  };
  const passed = CHECKS.filter(([title, expected]) => results[title] === expected).length;
  const failed = Object.keys(results).length - passed;
  return (
    <>
      <div className="db-row">
        <Button size="sm" variant="primary" onClick={() => run(CHECKS)}>시험 모두 실행</Button>
        <Badge variant={failed ? 'danger' : passed === CHECKS.length ? 'success' : 'neutral'} data-testid="summary">{CHECKS.length}개 중 통과 {passed} · 실패 {failed}</Badge>
      </div>
      <table className="db-spec-table">
        <thead><tr><th>시험</th><th>기대</th><th>실제</th><th>결과</th><th>실행</th></tr></thead>
        <tbody>
          {CHECKS.map((check) => {
            const [title, expected] = check;
            const actual = results[title];
            return (
              <tr key={title}>
                <td>{title}</td>
                <td>{expected}</td>
                <td>{actual ?? '—'}</td>
                <td>{actual === undefined ? '아직' : <Badge variant={actual === expected ? 'success' : 'danger'}>{actual === expected ? '통과' : '실패'}</Badge>}</td>
                <td><Button size="xs" variant="outline" onClick={() => run([check])}>실행</Button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

function FormatsDemo({ log }: { log: (message: string) => void }) {
  const theme = useBookTheme();
  const [name, setName] = useState('CSV');
  const [added, setAdded] = useState<keyof typeof ADDED>('both');
  const sample = SAMPLES[name]!;
  const vc = added === 'none' ? plain : extended;
  const session = useMemo(() => vc.review([{ path: sample[0], content: sample[1] }], [{ path: sample[0], content: sample[2] }]), [vc, sample]);
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const review = state.files[0]!;
  const rejected = new Set([...(state.decisions.get(sample[0]) ?? [])].filter(([, decision]) => decision === 'rejected').map(([id]) => id));
  const result = review.compose(rejected);
  return (
    <>
      <table className="db-spec-table">
        <tbody>
          {[
            ['하는 일', '파일을 보고 맡을 형식을 고른다. 앞에 등록된 것부터 물어보고, 맡지 못하면 다음으로 넘긴다'],
            ['못 하는 일', '한 파일을 두 형식이 나눠 맡지 못한다. 엑셀이나 워드 같은 형식은 아직 없어 통째로만 정한다'],
            ['우리가 부르는 이름', 'FormatHandler(비교), FormatView(화면). 둘은 id로 짝을 짓는다'],
            ['등록하는 곳', 'createVersionControl(저장소, { formats })와 ReviewView의 views'],
            ['들어 있는 순서', '통째(그림) → 아웃라인 → JSON → CSV → 문서 → 글(나머지 모두)'],
          ].map(([title, text]) => <tr key={title}><th>{title}</th><td>{text}</td></tr>)}
        </tbody>
      </table>
      <div className="db-row">
        <ToggleGroup value={[name]} onValueChange={([next]) => next && setName(next)} aria-label="파일">
          {Object.keys(SAMPLES).map((key) => <Toggle key={key} value={key}>{key}</Toggle>)}
        </ToggleGroup>
      </div>
      <div className="db-row">
        <span>앱의 .env 형식</span>
        <ToggleGroup value={[added]} onValueChange={([next]) => next && setAdded(next as typeof added)} aria-label="앱의 .env 형식">
          {Object.entries(ADDED).map(([key, label]) => <Toggle key={key} value={key}>{label}</Toggle>)}
        </ToggleGroup>
        <Badge variant="info" data-testid="handler">맡은 형식: {NAMES[review.body.type]}</Badge>
      </div>
      <div className="vc-demo">
        <ReviewView session={session} renderMarkdown={renderMarkdown} views={added === 'both' ? [envView] : undefined} theme={theme} />
      </div>
      {typeof result === 'string' && (
        <div className="db-pane">
          <strong>거절한 것을 되돌린 최종 내용</strong>
          <pre className="db-pre db-pre-tall" aria-label="최종 내용">{result}</pre>
        </div>
      )}
      <Checks log={log} />
    </>
  );
}

export default {
  group: '검토',
  order: 2,
  title: '형식 Registry',
  badge: '형식 6개',
  exportPath: 'version-control',
  description: '파일 형식마다 견주는 방법과 화면을 따로 등록합니다. 파일을 고르면 어느 형식이 맡았는지 보이고, 앱이 .env 형식을 더했을 때와 아닐 때를 바꿔 볼 수 있습니다.',
  spec: [
    { name: 'accepts', type: '(path, contents) => boolean', description: '이 파일을 맡을지' },
    { name: 'compare', type: '(input, tools) => Comparison | null', description: '변경 목록, 화면 자료, 거절한 것을 빼고 다시 만드는 함수. 다룰 수 없으면 null' },
    { name: 'oneSided', type: '(body, added) => body', description: '새 파일이나 지운 파일로 보여 줄 때. 없으면 다음 형식이 보여 준다' },
    { name: 'isValid', type: '(text, path) => boolean', description: '합친 글을 저장해도 되는지' },
    { name: 'links', type: '(text) => string[]', description: '끊어졌는지 살필 링크' },
  ],
  render: (log) => <FormatsDemo log={log} />,
} satisfies BookPage;
