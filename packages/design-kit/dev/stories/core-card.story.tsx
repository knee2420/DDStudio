import { Card, type CardTone } from '../../src/core/layout/card';
import { StyleSpec } from '../StyleSpec';
import type { Story } from '../story';

const CALLOUT_TONES: CardTone[] = ['note', 'tip', 'important', 'warning', 'caution'];

const story: Story = {
  id: 'card',
  group: 'core-layout',
  order: 30,
  title: 'Card',
  description: '표면 변형(outlined · panel · floating · synced)과 콜아웃 5색 프레임 조각입니다.',
  importPath: "import { Card } from 'design-kit/core/layout/card';",
  render: ({ revision }) => (
    <div className="sb-stack">
      <StyleSpec
        label="Card — Outlined / Panel / Floating / Synced"
        selector=".dk-card[data-variant='panel']"
        revision={revision}
        tokens={['--dd-background', '--dd-panel', '--dd-border', '--dd-accent', '--dd-radius', '--dd-shadow']}
        properties={['padding', 'border-radius', 'background-color', 'border-color']}
      >
        <div className="sb-stack">
          <Card variant="outlined" padding="md">
            <strong>Outlined</strong> — 기본 카드 · 북마크 · 문서 임베드
          </Card>
          <Card variant="panel" padding="md">
            <strong>Panel</strong> — 코드 블록 · 입력 패널
          </Card>
          <Card variant="floating" padding="md">
            <strong>Floating</strong> — 찾기 · 마커 노트 · 제안 카드
          </Card>
          <Card variant="synced" padding="md">
            <strong>Synced</strong> — 동기화 블록 강조 테두리
          </Card>
        </div>
      </StyleSpec>

      <StyleSpec
        label="Card — Callout 5색"
        selector=".dk-card[data-tone='note']"
        revision={revision}
        tokens={CALLOUT_TONES.map((tone) => `--dd-callout-${tone}`)}
        properties={['border-left-color', 'border-left-width', 'background-color', 'border-radius', 'padding']}
      >
        <div className="sb-stack">
          {CALLOUT_TONES.map((tone) => (
            <Card key={tone} variant="callout" tone={tone}>
              <strong>{tone}</strong> — 콜아웃 표면 예시
            </Card>
          ))}
        </div>
      </StyleSpec>
    </div>
  ),
};

export default story;
