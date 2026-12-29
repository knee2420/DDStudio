import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = { group: 'text', order: 7, title: '형광펜', description: '고른 글자를 칠합니다.', doc, markdown };

export default demo;
