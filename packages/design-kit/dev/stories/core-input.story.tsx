import { useState } from 'react';
import { Input } from '../../src/core/inputs/input';
import { StyleSpec } from '../StyleSpec';
import type { Story, StoryContext } from '../story';

function InputBook({ revision, log }: StoryContext) {
  const [value, setValue] = useState('문서 제목');

  return (
    <div className="sb-stack">
      <StyleSpec
        label="Input — Default"
        selector="input"
        revision={revision}
        tokens={['--dd-background', '--dd-border', '--dd-accent', '--dd-control-height', '--dd-radius-sm']}
        properties={['min-height', 'padding', 'font-size', 'border-radius', 'background-color', 'box-shadow']}
      >
        <Input
          value={value}
          placeholder="내용 입력"
          onChange={(e) => {
            setValue(e.target.value);
            log('Input.change', e.target.value);
          }}
        />
      </StyleSpec>

      <StyleSpec
        label="Input — Inline & Invalid & Small"
        selector="input[data-invalid='true']"
        revision={revision}
        tokens={['--dd-delete', '--dd-control-height-sm', '--dd-hover']}
        properties={['min-height', 'box-shadow', 'border-radius']}
      >
        <div className="sb-row">
          <Input variant="inline" defaultValue="인라인 제목 (호버 시 배경)" />
          <Input size="sm" type="search" placeholder="검색..." />
          <Input invalid defaultValue="유효하지 않은 값" />
          <Input disabled defaultValue="비활성화" />
        </div>
      </StyleSpec>
    </div>
  );
}

const story: Story = {
  id: 'input',
  group: 'core-inputs',
  order: 12,
  title: 'Input',
  description: '기본 입력칸, 테두리 없는 인라인 입력, 검색·날짜 입력에 공통으로 쓰는 조각입니다.',
  importPath: "import { Input } from 'design-kit/core/inputs/input';",
  render: (ctx) => <InputBook {...ctx} />,
};

export default story;
