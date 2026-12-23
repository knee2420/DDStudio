import type { BookPage } from 'dev-book';
import type { RenderSource } from '../../src/index';
import { DEFAULT_PROVIDERS, RendererView } from '../../src/react';
import '../dev.css';

const bytes = (text: string) => new TextEncoder().encode(text);
const FILES: { label: string; source: RenderSource; marked?: boolean }[] = [
  {
    label: '이미지',
    marked: true,
    source: {
      id: 'svg',
      name: '도표.svg',
      bytes: bytes('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160"><rect width="320" height="160" fill="teal"/><circle cx="160" cy="80" r="40" fill="white"/></svg>'),
    },
  },
  { label: '깨진 PDF', source: { id: 'broken', name: '깨짐.pdf', bytes: bytes('PDF가 아님') } },
  { label: '깨진 이미지', source: { id: 'broken-image', name: '깨짐.png', bytes: bytes('그림이 아님') } },
  { label: '모르는 형식', source: { id: 'zip', name: '묶음.zip', bytes: bytes('') } },
];

export default {
  group: '도구',
  order: 6,
  title: '이미지와 그 밖의 파일',
  badge: '4 경우',
  exportPath: 'renderer/react',
  description: '이미지는 끌어서 옮기고 Ctrl+휠이나 단추로 확대합니다. 깨진 파일과 아직 볼 수 없는 형식을 열면 까닭을 알립니다.',
  render: (log) =>
    FILES.map(({ label, source, marked }) => (
      <section key={label} aria-label={label}>
        <strong>{label}</strong>
        <div className="renderer-demo" style={{ height: 260 }}>
          <RendererView
            providers={DEFAULT_PROVIDERS}
            source={source}
            markers={marked ? [{ id: 'c', kind: 'highlight', page: 1, label: '원', region: { x: 0.375, y: 0.25, width: 0.25, height: 0.5 } }] : undefined}
            onMarkerClick={(marker) => log(`표시 누름: ${marker.label}`)}
          />
        </div>
      </section>
    )),
} satisfies BookPage;
