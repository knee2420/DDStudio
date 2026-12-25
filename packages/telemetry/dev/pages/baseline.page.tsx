import type { BookPage } from 'dev-book';
import { summarize, type SpanRecord } from '../../src/index';
import { SummaryTable } from '../../src/react';

const span = (name: string, durationMs: number, index: number): SpanRecord => ({ kind: 'span', service: '화면', scope: 'telemetry', name, at: index * 1000, durationMs, traceId: `${index}`, spanId: `${name}${index}`, parentId: null, status: 'ok', error: null, attributes: {}, events: [] });
const SAMPLE = Array.from({ length: 20 }, (_, i) => [span('document.open.read', 4 + (i % 5), i), span('document.open.parse', 40 + i * 2, i), span('document.open.render', i === 19 ? 900 : 210 + i, i)]).flat();

export default {
  group: '써 보기',
  order: 2,
  title: '이름별 시간 표',
  badge: '표',
  exportPath: 'telemetry/react',
  description: '여러 번 잰 것을 이름마다 모읍니다. 고치기 전과 후를 견줄 때 씁니다. 아래 숫자는 지어낸 예입니다.',
  spec: [
    { name: 'summarize', type: '(records) => NameSummary[]', description: '횟수, 가운데 값, 느린 5%의 경계, 가장 느린 것' },
    { name: 'buildTraces', type: '(records) => Trace[]', description: '한 흐름씩 나무로 묶고, 안쪽을 뺀 시간도 낸다' },
  ],
  render: () => <SummaryTable rows={summarize(SAMPLE)} />,
} satisfies BookPage;
