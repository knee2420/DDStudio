import { OtpField } from '../../../src/core/inputs/otp-field';
import type { StoryMeta } from '../../story';

const story: StoryMeta = {
  group: 'inputs',
  order: 13,
  title: 'OtpField',
  tier: 'Tier 3',
  basePart: '@base-ui/react/otp-field',
  exportPath: "import { OtpField } from 'design-kit/core/inputs/otp-field';",
  description: '2단계 인증(OTP) 코드 입력.',
  render: (log) => (
    <OtpField.Root length={6} onValueComplete={(code) => log(`OTP complete: ${code}`)}>
      <OtpField.Input aria-label="코드 1" />
      <OtpField.Input aria-label="코드 2" />
      <OtpField.Input aria-label="코드 3" />
      <OtpField.Separator>-</OtpField.Separator>
      <OtpField.Input aria-label="코드 4" />
      <OtpField.Input aria-label="코드 5" />
      <OtpField.Input aria-label="코드 6" />
    </OtpField.Root>
  ),
};

export default story;
