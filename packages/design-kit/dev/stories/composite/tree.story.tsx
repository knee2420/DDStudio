import { Tree, type TreeNodeData } from '../../../src/core/composite/tree';
import type { StoryMeta } from '../../story';

const TREE_NODES: Record<string, TreeNodeData> = {
  root: { id: 'root', label: 'DDStudio', children: ['packages', 'apps'] },
  packages: { id: 'packages', label: 'packages', children: ['design-kit', 'editor-markdown'] },
  'design-kit': { id: 'design-kit', label: 'design-kit', children: ['tokens', 'core'] },
  tokens: { id: 'tokens', label: 'tokens.css' },
  core: { id: 'core', label: 'core/' },
  'editor-markdown': { id: 'editor-markdown', label: 'editor-markdown' },
  apps: { id: 'apps', label: 'apps', children: ['desktop'] },
  desktop: { id: 'desktop', label: 'desktop' },
};

const story: StoryMeta = {
  group: 'composite',
  order: 3,
  title: 'Tree',
  tier: 'Tier 2',
  basePart: '@headless-tree/react + @headless-tree/core',
  docsUrl: 'https://headless-tree.lukasbach.com',
  exportPath: "import { Tree } from 'design-kit/core/composite/tree';",
  description: '파일 탐색기 및 아웃라인/목차 사이드 트리. Base UI에 없는 전용 계층 트리 프리미티브로 @headless-tree/core를 사용합니다.',
  propsSpec: [
    { name: 'rootId', type: 'string', description: '최상위 루트 노드 ID' },
    { name: 'nodes', type: 'Record<string, TreeNodeData>', description: '엔진 스냅샷에서 어댑팅한 노드 맵' },
    { name: 'initialExpandedItems', type: 'string[]', defaultValue: '[]', description: '초기 펼쳐진 폴더 ID 목록' },
    { name: 'initialSelectedItems', type: 'string[]', defaultValue: '[]', description: '초기 선택된 항목 ID 목록' },
    { name: 'onSelect', type: '(selectedIds: string[]) => void', description: '선택 변경 시 엔진 명령 연결 콜백' },
  ],
  extensionsSpec: [
    {
      feature: '동기 데이터 · 단일 선택 · 단축키',
      status: '기본 포함',
      provider: 'syncDataLoaderFeature, selectionFeature, hotkeysCoreFeature',
      description: '현재 Tree.tsx에 기본 연결됨 (방향키 탐색, ARIA treeitem, 동기 노드 트리)',
    },
    {
      feature: '대용량 폴더 지연 로딩',
      status: '확장 가능',
      provider: 'asyncDataLoaderFeature',
      description: '폴더를 펼칠 때만 파일/리소스 엔진에서 하위 목록을 비동기 조회 및 캐시 갱신',
    },
    {
      feature: '인라인 이름 바꾸기 (F2)',
      status: '확장 가능',
      provider: 'renamingFeature',
      description: 'F2 또는 컨텍스트 메뉴로 인라인 입력 전환 후 onRename(id, nextName) → 엔진 rename 연결',
    },
    {
      feature: '드래그 & 드롭 파일/항목 이동',
      status: '확장 가능',
      provider: 'dragAndDropFeature, keyboardDragAndDropFeature',
      description: '마우스 및 키보드 기반 재정렬·폴더 이동 및 외부 드롭 타겟 처리',
    },
    {
      feature: '다중 체크박스 선택',
      status: '확장 가능',
      provider: 'checkboxesFeature',
      description: '일괄 삭제·에이전트 컨텍스트 첨부 등을 위한 트리 단위 체크 상태 관리',
    },
    {
      feature: '트리 내 검색 · 일괄 펼침',
      status: '확장 가능',
      provider: 'searchFeature, expandAllFeature',
      description: '키보드 타이핑 검색/필터링 및 전체 펼치기·접기 일괄 제어',
    },
    {
      feature: '행 우클릭 메뉴 · 상태 배지',
      status: '조합 가능',
      provider: 'design-kit/core/overlays/context-menu + badge',
      description: '조립층(Workbench)에서 행 슬롯을 ContextMenu.Trigger · Badge와 합성',
    },
  ],
  tuningNotes: [
    'design-kit의 Tree는 파일시스템·에디터 문서를 직접 모르고 id/label/children/콜백만 주고받는 순수 뷰로 유지합니다.',
    '엔진이 변경 이벤트를 발행하면 어댑터에서 nodes(Record<string, TreeNodeData>)만 갱신해 에이전트와 UI 상태를 동기화합니다.',
  ],
  render: (log) => (
    <div style={{ width: '280px', border: '1px solid var(--dd-border)', borderRadius: 'var(--dd-radius-md)', padding: '6px' }}>
      <Tree
        rootId="root"
        nodes={TREE_NODES}
        initialExpandedItems={['packages', 'design-kit']}
        onSelect={(ids) => log(`Tree selected: ${JSON.stringify(ids)}`)}
      />
    </div>
  ),
};

export default story;
