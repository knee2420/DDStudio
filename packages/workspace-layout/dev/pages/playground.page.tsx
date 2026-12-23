import type { WorkspacePageMeta } from '../page';
import { Playground } from '../Playground';

const page: WorkspacePageMeta = {
  group: 'demo',
  order: 1,
  title: 'Workspace 라이브 데모',
  layer: 'demo',
  exportPath: "import { WorkspaceShell } from 'workspace-layout/react';",
  docsUrl: 'https://dockview.dev/demo',
  description:
    'Dockview 기반 풀 워크스페이스 체험 페이지입니다. 탭 드래그 분할·도킹, 플로팅 그룹, 탭 우클릭 컨텍스트 메뉴, 사이드바 전환, 레이아웃 저장/복원을 직접 조작합니다. 탐색기·검색·팔레트(navigator)와 메모리 파일(filesystem)을 앱처럼 이어 붙였습니다.',
  notes: [
    '탐색기에서 문서를 누르면 탭이 열리고, 탭을 바꾸면 탐색기가 그 문서를 가리킵니다. 이름을 바꾸거나 옮기면 열린 탭도 따라갑니다.',
    'Ctrl+P로 문서를, Ctrl+K로 명령을 찾습니다. 지금 쓸 수 없는 명령은 흐리게 보입니다.',
    '"앱 다시 켜기"를 누르면 저장해 둔 탭 배치와 펼침 상태로 되돌아옵니다. 저장하지 않은 탭을 닫으면 먼저 묻습니다.',
    '탭을 드래그해 에디터 상·하·좌·우 드롭 컴퍼스 영역에 놓으면 그룹이 분할·병합됩니다.',
    '탭에서 마우스 오른쪽 버튼을 누르면 design-kit ContextMenu(닫기, 오른쪽 분할, 고정, 플로팅, 새 창 분리)가 열립니다.',
    '"비교 분할" 프리셋 또는 Ctrl+J 로 하단 패널을 열면 api.toJSON() 실시간 레이아웃 JSON을 확인할 수 있습니다.',
  ],
  render: (log) => <Playground logAction={log} />,
};

export default page;
