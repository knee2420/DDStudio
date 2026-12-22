import { Combobox } from '../../../src/core/inputs/combobox';
import type { StoryMeta } from '../../story';

const ITEMS = ['Gemini-3.8-flash', 'Gemini-3.1-pro', 'Gemini-3.5-flash-lite', 'Gemma4-31b'];

const story: StoryMeta = {
  group: 'inputs',
  order: 5,
  title: 'Combobox / Autocomplete',
  tier: 'Tier 1',
  basePart: '@base-ui/react/combobox, @base-ui/react/autocomplete',
  exportPath: "import { Combobox, Autocomplete } from 'design-kit/core/inputs/combobox';",
  description: '태그·모델 다중/단일 검색 선택 및 입력형 자동완성.',
  render: (log) => (
    <div style={{ width: '280px' }}>
      <Combobox.Root items={ITEMS} onValueChange={(v) => log(`Combobox: ${v}`)}>
        <Combobox.InputGroup>
          <Combobox.Input placeholder="모델 검색..." />
          <Combobox.Clear aria-label="지우기" />
          <Combobox.Trigger aria-label="목록 열기" />
        </Combobox.InputGroup>
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.Empty>결과 없음</Combobox.Empty>
              <Combobox.List>
                {(item: string) => (
                  <Combobox.Item key={item} value={item}>
                    {item}
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    </div>
  ),
};

export default story;
