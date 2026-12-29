import { Kbd, KbdGroup } from 'design-kit/core/display/kbd';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import type { IWatermarkPanelProps } from 'dockview-react';
import type { ReactNode } from 'react';

export interface WatermarkCallbacks {
  /** 카드 대신 보일 것 */
  content?: ReactNode;
  onNewPanel?: () => void;
  onOpenCommandPalette?: () => void;
}

export function createWorkspaceWatermark(callbacks: WatermarkCallbacks = {}) {
  return function WorkspaceWatermark(_props: IWatermarkPanelProps) {
    if (callbacks.content) return <div className="dd-ws-watermark">{callbacks.content}</div>;
    return (
      <div className="dd-ws-watermark">
        <Card variant="panel" className="dd-ws-watermark-card">
          <Card.Header>
            <Card.Title>열려 있는 패널이 없습니다</Card.Title>
            <Card.Description>좌측 탐색기에서 항목을 선택하거나 새 탭을 열어 작업을 시작하세요.</Card.Description>
          </Card.Header>
          <Card.Content>
            <div className="dd-ws-watermark-shortcuts">
              <div className="dd-ws-shortcut-row">
                <span>명령 팔레트</span>
                <KbdGroup><Kbd>Ctrl</Kbd><Kbd>K</Kbd></KbdGroup>
              </div>
              <div className="dd-ws-shortcut-row">
                <span>방금 닫은 탭 복원</span>
                <KbdGroup><Kbd>Ctrl</Kbd><Kbd>Shift</Kbd><Kbd>T</Kbd></KbdGroup>
              </div>
              <div className="dd-ws-shortcut-row">
                <span>오른쪽으로 분할</span>
                <KbdGroup><Kbd>Ctrl</Kbd><Kbd>\</Kbd></KbdGroup>
              </div>
            </div>
          </Card.Content>
          <Card.Footer>
            {callbacks.onNewPanel && (
              <Button size="sm" variant="primary" onClick={callbacks.onNewPanel}>
                새 탭 열기
              </Button>
            )}
            {callbacks.onOpenCommandPalette && (
              <Button size="sm" variant="outline" onClick={callbacks.onOpenCommandPalette}>
                명령 찾기
              </Button>
            )}
          </Card.Footer>
        </Card>
      </div>
    );
  };
}
