import { PasswordField } from '../../../src/core/inputs/password-field';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 12,
  title: 'PasswordField',
  tier: 'Tier 3',
  basePart: '@base-ui/react/password-field',
  exportPath: "import { PasswordField } from 'design-kit/core/inputs/password-field';",
  description: '인증(auth), API 키 입력 등 보기/숨기기 토글이 붙은 입력창.',
  render: (log) => (
    <div style={{ width: '280px' }}>
      <PasswordField.Root onRevealedChange={(r) => log(`Password revealed: ${r}`)}>
        <PasswordField.Group>
          <PasswordField.Input placeholder="API 키 입력" />
          <PasswordField.Toggle aria-label="비밀번호 표시 전환" />
        </PasswordField.Group>
      </PasswordField.Root>
    </div>
  ),
};

export default story;
