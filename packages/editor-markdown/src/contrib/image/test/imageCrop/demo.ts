import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'media',
  order: 5,
  title: '이미지 자르기와 마스크',
  description: '이미지의 일부만 남기거나 둥근 모양으로 오려 냅니다.',
  doc,
  markdown,
};

export default demo;
