import { Button } from '../../../src/core/inputs/button';
import { Field, Fieldset, Form } from '../../../src/core/inputs/field';
import { Input } from '../../../src/core/inputs/input';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 11,
  title: 'Field / Fieldset / Form',
  tier: 'Tier 2',
  basePart: '@base-ui/react/field, @base-ui/react/fieldset, @base-ui/react/form',
  exportPath: "import { Field, Fieldset, Form } from 'design-kit/core/inputs/field';",
  description: '라벨·설명·유효성 오류 메시지 결합 폼.',
  render: (log) => (
    <Form
      style={{ width: '320px' }}
      onFormSubmit={(values) => log(`Form submitted: ${JSON.stringify(values)}`)}
    >
      <Fieldset.Root>
        <Fieldset.Legend>프로젝트 설정</Fieldset.Legend>
        <Field.Root name="workspaceName">
          <Field.Label>워크스페이스 이름</Field.Label>
          <Field.Control render={<Input placeholder="예: DDStudio Core" required />} />
          <Field.Description>최소 2자 이상 입력하세요.</Field.Description>
          <Field.Error />
        </Field.Root>
        <Button type="submit" variant="primary">확인</Button>
      </Fieldset.Root>
    </Form>
  ),
};

export default story;
