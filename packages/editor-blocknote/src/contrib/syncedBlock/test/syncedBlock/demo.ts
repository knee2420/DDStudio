import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 16,
  title: '동기화 블록',
  description: '다른 문서의 블록 하나를 여기서도 보고 고칩니다. 고치면 원본이 바뀝니다.',
  doc,
  markdown,
};

export default demo;
