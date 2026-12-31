import type { Demo } from '../../../dev/demo';
import type { DiffPane, DiffRow } from '../../../src/index';
import doc from './doc.md?raw';

const table = (value: string) => `| 이름 | 하루 |\n| --- | --- |\n| 하늘 | ${value} |`;
const [oldText, newText] = ['검토는 파일마다 한다.', '검토는 변경마다 한다.'];
const before = `# 회의록\n\n${oldText}\n\n${table('8시간')}\n\n이 줄은 지운다.\n\n끝.`;
const after = `# 회의록\n\n${newText}\n\n${table('6시간')}\n\n끝.\n\n- [ ] 새 할 일`;
const plain = (first: number, last = first): DiffRow => ({ lines: [first, last], change: null, tone: null });
const removed = (change: string, first: number, last = first, text?: string): DiffRow => ({ lines: [first, last], change, tone: 'removed', ...(text && { other: { text, is: 'after' as const } }) });
const added = (change: string, first: number, last = first, text?: string): DiffRow => ({ lines: [first, last], change, tone: 'added', ...(text && { other: { text, is: 'before' as const } }) });
const both = (change: string, first: number, last: number, text: string): DiffRow => ({ lines: [first, last], change, tone: 'modified', other: { text, is: 'before', gone: true } });

const split: DiffPane[] = [
  { markdown: before, rows: [plain(1), removed('글', 3, 3, newText), removed('표', 5, 7, table('6시간')), removed('지움', 9), plain(11), null] },
  { markdown: after, rows: [plain(1), added('글', 3, 3, oldText), added('표', 5, 7, table('8시간')), null, plain(9), added('할 일', 11)] },
];
const unified: DiffPane[] = [
  { markdown: after.replace('\n\n끝.', '\n\n이 줄은 지운다.\n\n끝.'), rows: [plain(1), both('글', 3, 3, oldText), both('표', 5, 7, table('8시간')), removed('지움', 9), plain(11), added('할 일', 13)] },
];

const demo: Demo = {
  group: 'review',
  order: 90,
  title: '문서 비교',
  description: '앞뒤가 달라진 문서를 편집기 모양 그대로 나란히 놓거나 하나로 합쳐 보입니다.',
  doc,
  markdown: after,
  compare: { split, unified },
};

export default demo;
