import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = { group: 'list', order: 5, title: '토글', description: '제목만 남기고 안의 내용을 접습니다.', doc, markdown };

export default demo;
