import { Listbox } from '../../../src/core/composite/listbox';
import type { StoryMeta } from '../../story';

const OPTIONS = ['workspace-layout', 'design-kit', 'editor-markdown', 'agent-runtime'];

const story: StoryMeta = {
  group: 'composite',
  order: 1,
  title: 'Listbox',
  tier: 'Tier 2',
  basePart: '@base-ui/react/listbox',
  exportPath: "import { Listbox } from 'design-kit/core/composite/listbox';",
  description: '팝업 없는 상시 노출 목록 (설정 목록, 결과 리스트).',
  render: (log) => (
    <div style={{ width: '260px' }}>
      <Listbox.Root defaultValue="design-kit" onValueChange={(v) => log(`Listbox: ${v}`)}>
        <Listbox.Label className="dd-listbox-label">패키지 선택</Listbox.Label>
        <Listbox.List style={{ marginTop: '6px' }}>
          {OPTIONS.map((opt) => (
            <Listbox.Item key={opt} value={opt}>
              {opt}
            </Listbox.Item>
          ))}
        </Listbox.List>
      </Listbox.Root>
    </div>
  ),
};

export default story;
