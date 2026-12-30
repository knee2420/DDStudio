import { z } from 'zod';
import { registerContextSource } from '../../../browser/contextSources';
import { ChoiceList, type Choices } from './choices';

const Web = z.enum(['off', 'ask', 'on']);
type Web = z.infer<typeof Web>;
const WEB: Choices<Web> = {
  off: { label: '웹 안 봄', detail: '작업 폴더와 붙인 자료만 봅니다. 열어 둔 웹 탭도 알리지 않습니다' },
  ask: { label: '웹은 묻고', detail: '밖으로 보낼 말을 보이고 허락을 받습니다' },
  on: { label: '웹도 봄', detail: '묻지 않고 찾아봅니다. 보던 웹 탭을 읽을 때는 묻습니다' },
};

registerContextSource<Web>({
  id: 'web', title: '웹', detail: '인터넷에서 찾아봐도 되는지 정합니다', icon: 'globe', order: 30,
  schema: Web,
  initial: 'ask',
  summarize: (_, value) => WEB[value].label,
  isActive: (_, value) => value !== 'off',
  Panel: ({ value, onChange }) => <ChoiceList label="웹" choices={WEB} value={value} onChange={onChange} />,
  resolve: (_, web) => ({ web }),
});
