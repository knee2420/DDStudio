import type { BookPage } from 'dev-book';
import { findInText, type SearchProvider } from '../../src/index';
import { SearchView } from '../../src/react';
import '../dev.css';

const DOCS = [
  { id: 'a', label: '회의록.md', detail: '기획', content: '출시 일정 논의\n출시는 2월 3일\n담당자 확인' },
  { id: 'b', label: 'release.md', detail: '개발', content: 'Release plan\nrelease 전에 서명 확인\n출시 점검표' },
];

const provider: SearchProvider = {
  async search(query, signal) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    signal.throwIfAborted();
    if (query.text === '오류') throw new Error('색인을 열 수 없습니다');
    if (query.text === '많이') {
      return { groups: [{ id: 'many', label: '큰 문서.md', matches: Array.from({ length: 5000 }, (_, i) => ({ line: i + 1, text: `많이 ${i + 1}`, ranges: [[0, 2] as const] })) }], truncated: true };
    }
    return { groups: DOCS.map(({ content, ...doc }) => ({ ...doc, matches: findInText(content, query) })).filter((group) => group.matches.length > 0) };
  },
};

export default {
  group: '찾기',
  order: 2,
  title: 'Search',
  badge: '문서별 묶음',
  exportPath: 'navigator/react',
  description: '"출시"나 "release"를 찾아보세요. "오류"는 실패를, "많이"는 5,000줄 결과를 보여 줍니다. 색인은 이 패키지에 없고 SearchProvider가 맡습니다.',
  spec: [
    { name: 'provider', type: 'SearchProvider', description: '검색어를 받아 문서별 줄을 돌려준다' },
    { name: 'onOpen', type: '(group, match) => void', description: '찾은 줄을 누를 때' },
  ],
  render: (log) => (
    <div className="nav-demo">
      <SearchView provider={provider} onOpen={(group, match) => log(`${group.label} ${match.line}번째 줄`)} />
    </div>
  ),
} satisfies BookPage;
