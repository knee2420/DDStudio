import { redact, type Sink } from '../../src/index';
import { featurePage, type T } from '../demo';

let agreed = false;
/** 밖으로 보내는 곳을 흉내 낸다. 받은 것을 그대로 적어 둔다 */
const outside = (notes: Record<string, string>): Sink => ({
  id: '밖',
  flushMs: 60_000,
  allowed: () => agreed,
  process: [redact({ allow: ['blocks', 'gen_ai.usage.input_tokens'], messages: 'drop' })],
  write: (records) => void (notes['밖'] = (notes['밖'] ?? '') + JSON.stringify(records)),
});
const status = (t: T, id: string) => t.demo.telemetry.status().find((item) => item.id === id);

export default featurePage({
  order: 2,
  title: '남길 곳, 동의, 가리기',
  does: '남길 곳을 여러 개 두고, 곳마다 동의를 묻고 가려서 남깁니다. 하나가 실패해도 앱과 다른 곳은 그대로입니다.',
  cannot: '글 속에 섞인 문서 이름은 알아보지 못합니다. 밖으로 보내는 곳에는 allow와 messages: "drop"을 씁니다.',
  ours: 'sinks: [{ id, kinds, allowed, process: [redact()], write }]',
  original: 'OpenTelemetry의 SpanProcessor / SpanExporter',
  sinks: ({ notes }) => [{ id: '고장', flushMs: 0, write: () => Promise.reject(new Error('디스크가 가득 참')) }, outside(notes)],
  actions: [
    { label: '로그 남기기', run: ({ telemetry }) => telemetry.measure('open', () => telemetry.log.info('C:\\Users\\지니\\비밀.md을 열었습니다')) },
  ],
  checks: [
    {
      title: '동의한 뒤의 것만, 가려서 나간다',
      steps: '동의하기 전과 후에 문서를 연다.',
      async run(t: T) {
        const { telemetry, notes } = t.demo;
        const record = () => telemetry.measure('open', { attributes: { blocks: 120, path: 'C:\\비밀.md' } }, () => telemetry.log.info('비밀.md을 열었습니다'));
        agreed = false;
        await t.code('동의하지 않고 문서 열기', () => (record(), telemetry.flush()));
        await t.expect('밖으로 나간 것이 없다', () => notes['밖'] ?? '없음', (s) => s === '없음');
        agreed = true;
        await t.code('동의하고 문서 열기', () => (record(), telemetry.flush()));
        await t.expect('블록 수는 나가고, 경로와 글은 나가지 않는다', () => notes['밖'] ?? '', (s) => s.includes('"blocks":120') && !s.includes('비밀'));
        agreed = false;
      },
    },
    {
      title: '한 곳이 고장 나도 나머지는 남는다',
      steps: '늘 실패하는 곳을 함께 두고 남긴다.',
      async run(t: T) {
        await t.code('로그 남기기', () => t.demo.telemetry.measure('open', () => t.demo.telemetry.log.info('여는 중')));
        await t.expect('화면에는 그대로 보인다', () => t.text('.dd-tm-log'), (s) => s.includes('여는 중'));
        await t.expect('고장 난 까닭과 밀린 개수를 안다', () => status(t, '고장'), (s) => s?.lastError === '디스크가 가득 참' && s.waiting === 2);
      },
    },
  ],
});
