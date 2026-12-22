import { useState } from 'react';
import { Select, type SelectOption } from '../../src/core/inputs/select';
import { StyleSpec } from '../StyleSpec';
import type { Story, StoryContext } from '../story';

const CALLOUTS: SelectOption[] = [
  { value: 'note', label: '참고' },
  { value: 'tip', label: '도움말' },
  { value: 'important', label: '중요' },
  { value: 'warning', label: '주의' },
  { value: 'caution', label: '위험' },
];

const LANGUAGES: SelectOption[] = [
  { value: 'plain', label: '일반 글자' },
  ...['bash', 'c', 'cpp', 'css', 'go', 'java', 'javascript', 'json', 'kotlin', 'markdown', 'python', 'rust', 'sql', 'typescript', 'yaml'].map(
    (lang) => ({ value: lang, label: lang }),
  ),
];

function SelectBook({ revision, log }: StoryContext) {
  const [callout, setCallout] = useState('note');
  const [language, setLanguage] = useState('typescript');

  return (
    <div className="sb-stack">
      <StyleSpec
        label="Select — 기본 드롭다운 (subtle)"
        selector="button"
        revision={revision}
        tokens={['--dd-background', '--dd-border', '--dd-control-height', '--dd-radius-sm', '--dd-shadow']}
        properties={['min-height', 'padding', 'font-size', 'border-radius', 'background-color', 'box-shadow']}
      >
        <Select
          ariaLabel="콜아웃 종류"
          variant="subtle"
          options={CALLOUTS}
          value={callout}
          onValueChange={(next) => {
            setCallout(next);
            log('Select.callout', next);
          }}
        />
      </StyleSpec>

      <StyleSpec
        label="Select — 검색형 Combobox (sm)"
        selector="button"
        revision={revision}
        tokens={['--dd-control-height-sm', '--dd-ui-size-small', '--dd-accent', '--dd-hover']}
        properties={['min-height', 'padding', 'font-size', 'border-radius', 'color']}
      >
        <div className="sb-row">
          <Select
            ariaLabel="코드 언어"
            variant="subtle"
            size="sm"
            searchable
            searchPlaceholder="언어 검색..."
            options={LANGUAGES}
            value={language}
            onValueChange={(next) => {
              setLanguage(next);
              log('Select.language', next);
            }}
          />
          <span style={{ color: 'var(--dd-muted)', fontSize: 'var(--dd-ui-size-small)' }}>
            선택됨: <code>{language}</code>
          </span>
        </div>
      </StyleSpec>
    </div>
  );
}

const story: Story = {
  id: 'select',
  group: 'core-inputs',
  order: 11,
  title: 'Select',
  description: '@base-ui/react 기반 드롭다운 및 검색형 콤보박스입니다. OS 네이티브 select를 대체합니다.',
  importPath: "import { Select } from 'design-kit/core/inputs/select';",
  render: (ctx) => <SelectBook {...ctx} />,
};

export default story;
