import { b, edit, featurePage, nodeOf, outlineOf } from '../outlineDemo';

const GROUPS = 300;
const EACH = 9;
/** 불릿 3,000개. 전부 펼쳐 둔다 */
const large = () => outlineOf('큰 파일', ...Array.from({ length: GROUPS }, (_, g) => b(`묶음 ${g}`, Array.from({ length: EACH }, (_, i) => b(`항목 ${g}-${i}`)))));

const scroller = (t: { all: (selector: string) => HTMLElement[] }) => t.all('.dd-outline-scroll')[0];

export default featurePage({
  order: 10,
  title: '큰 파일',
  does: '불릿이 수천 개여도 보이는 줄만 그려 가볍게 움직입니다. 이 견본은 3,000개를 모두 펼친 것입니다.',
  cannot: '보드는 모든 카드를 그립니다. 브라우저의 찾기(Ctrl+F)는 화면에 보이는 줄만 찾습니다. 편집기 안의 찾기는 아직 없습니다.',
  ours: 'OutlineEditor (@tanstack/react-virtual)',
  original: '원본에는 없던 기능',
  document: large,
  checks: [
    {
      title: '보이는 줄만 그린다',
      steps: '맨 아래까지 내린다.',
      async run(t) {
        await t.expect('그린 줄이 100개를 넘지 않는다', () => t.all('.dd-outline-row').length, (n) => n > 5 && n < 100);
        await t.act('맨 아래로 내리기', () => scroller(t), (el) => el.scrollTo(0, el.scrollHeight));
        await t.expect('마지막 줄이 보인다', () => t.text('.dd-outline-text'), (s) => s.endsWith(`항목 ${GROUPS - 1}-${EACH - 1}`));
      },
    },
    {
      title: '쓰던 줄은 멀리 내려도 살아 있다',
      steps: '「묶음 0」을 쓰다가 아래로 내린 뒤 이어서 쓴다.',
      async run(t) {
        await edit(t, '묶음 0');
        await t.act('아래로 내리기', () => scroller(t), (el) => el.scrollTo(0, 20_000));
        await t.type('!');
        await t.expect('쓰던 불릿에 들어간다', () => nodeOf(t, '묶음 0')?.text, (s) => s === '묶음 0!');
      },
    },
    {
      title: '글자 하나를 치는 데 걸리는 시간',
      steps: '한 글자를 스무 번 쳐서 화면이 바뀔 때까지의 시간을 잰다. 가운데 값을 본다.',
      async run(t) {
        await edit(t, '묶음 0');
        const times: number[] = [];
        await t.act('스무 글자 쓰기', () => document.activeElement ?? undefined, (el) => {
          for (let i = 0; i < 20; i += 1) {
            const start = performance.now();
            document.execCommand('insertText', false, 'a');
            el.getBoundingClientRect();
            times.push(performance.now() - start);
          }
        });
        await t.expect('50ms를 넘지 않는다 (컴퓨터에 따라 다름)', () => `${times.sort((a, z) => a - z)[10].toFixed(1)}ms`, (s) => parseFloat(s) < 50);
      },
    },
  ],
});
