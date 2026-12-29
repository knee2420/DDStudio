import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = { group: 'block', order: 14, title: '수식', description: 'LaTeX로 적은 수식을 그려서 보여 줍니다.', doc, markdown };

export default demo;
