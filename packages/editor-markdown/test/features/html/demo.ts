import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 18,
  title: 'HTML 원문 보존',
  description: '편집기가 모르는 표기를 버리지 않고, 적힌 글자 그대로 보여 주고 저장합니다.',
  doc,
  markdown,
};

export default demo;
