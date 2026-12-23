import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useMemo, useState } from 'react';
import { createListProvider, rankItems, type PaletteItem, type PaletteProvider } from '../../src/index';
import { Palette } from '../../src/react';

const DOCS: PaletteItem[] = ['요구사항.md', '첫 화면.md', '설정.md', '일정.md'].map((label) => ({ id: label, label, detail: '기획' }));

function PaletteDemo({ log }: { log: (message: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const providers = useMemo<PaletteProvider[]>(
    () => [
      {
        prefix: '',
        placeholder: '문서 이름 (명령은 >)',
        // 짧은 검색어일수록 늦게 답해, 옛 답이 새 답을 덮는지 볼 수 있다
        getItems: (query) => new Promise((resolve) => setTimeout(() => resolve(rankItems(query, DOCS)), query.length === 1 ? 600 : 50)),
        run: (item) => log(`문서 열기: ${item.label}`),
      },
      createListProvider({
        prefix: '>',
        placeholder: '명령',
        items: () => [
          { id: 'theme', label: '테마 바꾸기', group: '보기', keywords: ['dark', '다크'] },
          { id: 'split', label: '오른쪽으로 나누기', group: '보기', shortcut: 'Ctrl+\\' },
          { id: 'save', label: '저장', group: '파일', shortcut: 'Ctrl+S' },
          { id: 'publish', label: '내보내기', group: '파일', disabled: true },
          { id: 'fail', label: '실패하는 명령', group: '시험' },
        ],
        run: (item) => {
          if (item.id === 'fail') throw new Error('권한이 없습니다');
          log(`명령 실행: ${item.label}`);
        },
      }),
    ],
    [log],
  );
  return (
    <div className="db-row">
      <Button onClick={() => setOpen('')}>문서 찾기</Button>
      <Button onClick={() => setOpen('>')}>명령 실행</Button>
      <Palette
        open={open !== null}
        initialQuery={open ?? ''}
        onOpenChange={(next) => !next && setOpen(null)}
        providers={providers}
        recentIds={recent}
        onRun={(item) => setRecent([item.id, ...recent.filter((id) => id !== item.id)].slice(0, 3))}
        onRunError={(error) => log(`실행 실패: ${(error as Error).message}`)}
      />
    </div>
  );
}

export default {
  group: '찾기',
  order: 1,
  title: 'Palette',
  badge: '문서 · 명령',
  exportPath: 'navigator/react',
  description: '앞 글자로 문서와 명령을 오갑니다. 최근에 쓴 항목은 맨 위에 모입니다. 여는 단축키는 앱이 정합니다.',
  spec: [
    { name: 'providers', type: 'PaletteProvider[]', description: 'prefix가 가장 길게 맞는 쪽이 맡는다' },
    { name: 'recentIds', type: 'string[]', description: '최근 항목. 저장은 앱이 한다' },
    { name: 'onRunError', type: '(error, item) => void', description: '닫힌 뒤 실행이 실패했을 때' },
  ],
  render: (log) => <PaletteDemo log={log} />,
} satisfies BookPage;
