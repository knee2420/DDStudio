import type { OutlineDoc, WorkspaceFile } from '../src/index';

export const INITIAL_FILES: WorkspaceFile[] = [
  {
    path: 'docs/architecture.md',
    content: [
      '---',
      'title: DDStudio Architecture',
      'status: draft',
      'tags: [core, engine]',
      '---',
      '',
      '# 마이크로 2-kernel 개요',
      '',
      '모든 패키지는 index Facade를 통해서만 외부에 공개합니다.',
      '변경 감시는 초기 단계에서 가벼운 드라이버로 시작합니다.',
    ].join('\n'),
  },
  {
    path: 'docs/notes.md',
    content: '임시 메모 문서입니다.\n초기 문단 내용.',
  },
  {
    path: 'config/layout.json',
    content: JSON.stringify(
      { sidebar: { leftOpen: true, leftWidth: 250 }, theme: 'light', density: 'default' },
      null,
      2,
    ),
  },
];

export const AGENT_UPDATED_FILES: WorkspaceFile[] = [
  {
    path: 'docs/architecture.md',
    content: [
      '---',
      'title: DDStudio Architecture',
      'status: reviewed',
      'tags: [core, engine, version-control]',
      'owner: runtime-team',
      '---',
      '',
      '# 마이크로 2-kernel 개요',
      '',
      '모든 패키지는 단일 index Facade 출구로만 외부에 공개합니다.',
      '변경 감시는 초기 단계에서 가벼운 드라이버로 시작하고 필요 시 스펙업합니다.',
      '체크포인트는 비-Git 콘텐츠 해시 저장소를 사용합니다.',
    ].join('\n'),
  },
  {
    path: 'archive/notes.md',
    content: '임시 메모 문서입니다.\n초기 문단 내용.',
  },
  {
    path: 'config/layout.json',
    content: JSON.stringify(
      { sidebar: { leftOpen: true, leftWidth: 280 }, theme: 'dark', density: 'compact' },
      null,
      2,
    ),
  },
  {
    path: 'docs/diff-spec.md',
    content: '# 다층 Diff 명세\n\n폴더, 단어, 아웃라인, 속성, JSON Path, 3-Way 병합을 지원합니다.',
  },
];

export const SAMPLE_OUTLINE_BEFORE: OutlineDoc = {
  version: '1.0.0',
  id: 'OutlineRoot1',
  title: 'Roadmap',
  rootNodes: [
    {
      id: 'NodeSection1',
      text: '기반 엔진',
      nodeType: 'bullet',
      isCompleted: false,
      children: [
        { id: 'NodeFsItem01', text: 'filesystem 설계 #tier1', nodeType: 'checkbox', isCompleted: false, children: [] },
        { id: 'NodeDbItem02', text: 'local-store 설계 #tier1', nodeType: 'checkbox', isCompleted: false, children: [] },
      ],
    },
    {
      id: 'NodeSection2',
      text: '버전 관리',
      nodeType: 'bullet',
      isCompleted: false,
      children: [
        { id: 'NodeVcItem03', text: '비-Git 체크포인트 명세 #draft', nodeType: 'bullet', isCompleted: false, children: [] },
      ],
    },
  ],
};

export const SAMPLE_OUTLINE_AFTER: OutlineDoc = {
  version: '1.0.0',
  id: 'OutlineRoot1',
  title: 'Roadmap',
  rootNodes: [
    {
      id: 'NodeSection1',
      text: '기반 엔진',
      nodeType: 'bullet',
      isCompleted: false,
      children: [
        { id: 'NodeDbItem02', text: 'local-store 설계 #tier1', nodeType: 'checkbox', isCompleted: true, children: [] },
        { id: 'NodeFsItem01', text: 'filesystem Light/Heavy 스펙 #tier1 #ready', nodeType: 'checkbox', isCompleted: true, children: [] },
      ],
    },
    {
      id: 'NodeSection2',
      text: '버전 관리',
      nodeType: 'bullet',
      isCompleted: false,
      children: [
        { id: 'NodeVcItem03', text: '비-Git 체크포인트 명세 #approved', nodeType: 'checkbox', isCompleted: true, children: [] },
        { id: 'NodeNewItm04', text: 'Annotation 사이드카 연결', nodeType: 'bullet', isCompleted: false, children: [] },
      ],
    },
  ],
};

export const SAMPLE_MERGE_BASE = ['1. 공통 서론', '2. 기준 규칙 설명', '3. 마무리 요약'].join('\n');
export const SAMPLE_MERGE_LOCAL = ['1. 공통 서론 (로컬 수정)', '2. 기준 규칙 설명', '3. 마무리 요약'].join('\n');
export const SAMPLE_MERGE_EXTERNAL = ['1. 공통 서론 (에이전트 보완)', '2. 기준 규칙 설명', '3. 마무리 요약 (검토 완료)'].join('\n');
