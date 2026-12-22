import { FileText, Palette, Settings, Terminal } from 'lucide-react';
import { useState } from 'react';
import { CommandPalette } from '../../../src/core/composite/command-palette';
import { Kbd } from '../../../src/core/display/kbd';
import { Button } from '../../../src/core/inputs/button';
import type { StoryMeta } from '../../story';

function CommandDemo({ log }: { log: (msg: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
      <Button variant="outline" onClick={() => setOpen(true)}>
        명령 팔레트 열기 <Kbd>Ctrl+K</Kbd>
      </Button>
      <CommandPalette
        open={open}
        onOpenChange={setOpen}
        enableGlobalShortcut
        items={[
          { id: 'new-doc', label: '새 문서 만들기', shortcut: 'Ctrl+N', icon: <FileText size={14} />, onSelect: () => log('Command: 새 문서') },
          { id: 'theme', label: '테마 전환 (Light / Dark)', shortcut: 'Ctrl+T', icon: <Palette size={14} />, onSelect: () => log('Command: 테마 전환') },
          { id: 'settings', label: '설정 열기', shortcut: 'Ctrl+,', icon: <Settings size={14} />, onSelect: () => log('Command: 설정') },
          { id: 'logs', label: '런타임 로그 보기', icon: <Terminal size={14} />, onSelect: () => log('Command: 런타임 로그') },
        ]}
      />
    </div>
  );
}

const story: StoryMeta = {
  group: 'composite',
  order: 2,
  title: 'CommandPalette',
  tier: 'Tier 2',
  basePart: '@base-ui/react/dialog + @base-ui/react/autocomplete (자체 조합 복합 부품)',
  exportPath: "import { CommandPalette } from 'design-kit/core/composite/command-palette';",
  description: '워크벤치 전역 명령 실행 및 빠른 검색 팔레트 (Ctrl+K). Base UI 전용 Command가 없어 Dialog와 Autocomplete를 조합해 구현했습니다.',
  propsSpec: [
    { name: 'items', type: 'CommandItem[]', description: '실행 가능한 명령·검색 결과 목록' },
    { name: 'open / defaultOpen', type: 'boolean', defaultValue: 'false', description: '팔레트 열림 상태' },
    { name: 'enableGlobalShortcut', type: 'boolean', defaultValue: 'false', description: '전역 Ctrl+K / Cmd+K 단축키 바인딩' },
  ],
  extensionsSpec: [
    {
      feature: '실시간 키워드 필터 · 단축키 표시',
      status: '기본 포함',
      provider: 'Base UI Autocomplete + Dialog',
      description: 'label + keywords 검색 매칭, Ctrl+K 전역 토글, 키보드 하이라이트 탐색',
    },
    {
      feature: '그룹 섹션 헤더 (CommandItem.group)',
      status: '확장 가능',
      provider: 'CommandItem.group + Autocomplete.Group',
      description: 'CommandItem.group 필드를 기준으로 명령/문서/에이전트 액션 그룹 헤더 렌더링',
    },
    {
      feature: '비동기 검색 프로바이더 · 퍼지 점수',
      status: '확장 가능',
      provider: 'onQueryChange / async source adapter',
      description: '워크벤치 검색 엔진·최근 사용 이력·에이전트 도구 레지스트리 결과 스트리밍 연결',
    },
    {
      feature: '중첩 2단계 팔레트 (Nested Flow)',
      status: '확장 가능',
      provider: 'Breadcrumb stack + Esc 복귀',
      description: '예: "테마 전환" 선택 시 하위 프리셋 목록으로 드릴다운 후 Esc로 상위 복귀',
    },
  ],
  tuningNotes: [
    'cmdk가 @radix-ui/*를 끌어들이는 문제를 피하기 위해 순수 Base UI 조합으로 구현해 단일 베이스 체계를 유지합니다.',
  ],
  render: (log) => <CommandDemo log={log} />,
};

export default story;
