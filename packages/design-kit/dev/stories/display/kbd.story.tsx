import { Kbd, KbdGroup } from '../../../src/core/display/kbd';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'display',
  order: 2,
  title: 'Kbd',
  tier: 'Tier 1',
  basePart: '순수 UI 프리미티브',
  exportPath: "import { Kbd, KbdGroup } from 'design-kit/core/display/kbd';",
  description: '메뉴·툴팁·명령 팔레트 단축키 표시.',
  extensionsSpec: [
    {
      feature: '단일 키 / 키 조합 묶음',
      status: '기본 포함',
      provider: 'Kbd, KbdGroup',
      description: '--dd-mono-font 기반 키캡 시각 표현 및 조합 간격 유지',
    },
    {
      feature: 'OS별 자동 키 기호 변환 (Mac / Win)',
      status: '확장 가능',
      provider: 'normalizeShortcut(keys, platform)',
      description: 'Mod/Meta/Alt 문자열을 ⌘/⌥ 또는 Ctrl/Alt 로 플랫폼에 맞게 자동 치환',
    },
    {
      feature: 'Tooltip · Menu.Shortcut 결합',
      status: '조합 가능',
      provider: 'design-kit/core/overlays/tooltip, menu',
      description: '아이콘 버튼 툴팁이나 메뉴 항목 우측 단축키 힌트에 그대로 삽입',
    },
  ],
  render: () => (
    <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
      <KbdGroup><Kbd>Ctrl</Kbd><Kbd>K</Kbd></KbdGroup>
      <KbdGroup><Kbd>Ctrl</Kbd><Kbd>Shift</Kbd><Kbd>P</Kbd></KbdGroup>
      <Kbd>Esc</Kbd>
    </div>
  ),
};

export default story;
