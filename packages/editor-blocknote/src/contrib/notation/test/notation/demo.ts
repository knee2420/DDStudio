import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = { group: 'reference', order: 20, title: '수식과 주석', description: '글자로 적힌 표기를 그려서 보여 줍니다.', doc, markdown };

export default demo;
