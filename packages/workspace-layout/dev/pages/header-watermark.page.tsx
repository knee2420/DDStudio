import { Kbd, KbdGroup } from 'design-kit/core/display/kbd';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import type { WorkspacePageMeta } from '../page';

const page: WorkspacePageMeta = {
  group: 'browser',
  order: 2,
  title: 'GroupHeaderActions & Watermark',
  layer: 'browser',
  exportPath: "import { createGroupHeaderActions, createWorkspaceWatermark } from 'workspace-layout/react';",
  description: '각 Dockview 그룹 우상단의 분할·최대화·플로팅·Popout 액션 바와, 열린 탭이 없을 때 나타나는 Watermark 빈 화면 컴포넌트입니다.',
  notes: [
    'createGroupHeaderActions 는 design-kit Button + Tooltip + Menu 를 결합합니다.',
    'createWorkspaceWatermark 는 design-kit Card + Button + Kbd 로 일관된 단축키 가이드를 제공합니다.',
  ],
  render: (log) => (
    <Card variant="panel" style={{ width: '360px' }}>
      <Card.Header>
        <Card.Title>빈 워크스페이스 상태 (Watermark)</Card.Title>
        <Card.Description>열려 있는 패널이 없을 때 표시되는 안내 카드 미리보기</Card.Description>
      </Card.Header>
      <Card.Content>
        <div className="wl-meta-row" style={{ justifyContent: 'space-between' }}>
          <span>빠른 명령</span>
          <KbdGroup><Kbd>Ctrl</Kbd><Kbd>K</Kbd></KbdGroup>
        </div>
      </Card.Content>
      <Card.Footer>
        <Button size="sm" variant="primary" onClick={() => log('Watermark action: 새 탭')}>새 탭 열기</Button>
      </Card.Footer>
    </Card>
  ),
};

export default page;
