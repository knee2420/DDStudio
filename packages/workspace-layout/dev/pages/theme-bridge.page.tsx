import type { WorkspacePageMeta } from '../page';

const MAPPINGS = [
  ['--dv-background-color', 'var(--dd-bg)', '전체 배경'],
  ['--dv-tabs-and-actions-container-background-color', 'var(--dd-panel)', '탭 바 배경'],
  ['--dv-activegroup-visiblepanel-tab-background-color', 'var(--dd-bg)', '활성 탭 배경'],
  ['--dv-activegroup-hiddenpanel-tab-color', 'var(--dd-muted)', '비선택 탭 글자'],
  ['--dv-separator-border', 'var(--dd-border)', '분할 경계선'],
  ['--dv-active-sash-color', 'var(--dd-accent)', '리사이즈 핸들 호버 강조'],
  ['--dv-drag-over-background-color', 'var(--dd-accent-soft)', '드래그 도킹 미리보기 영역'],
  ['--dv-floating-box-shadow', 'var(--dd-shadow-lg)', '플로팅 창 그림자'],
];

const page: WorkspacePageMeta = {
  group: 'browser',
  order: 4,
  title: 'DockviewThemeBridge (--dd-*)',
  layer: 'browser',
  exportPath: "import { workspaceTheme } from 'workspace-layout/react';",
  description: 'Dockview의 --dv-* CSS 변수를 design-kit의 --dd-* 토큰에 1:1로 매핑해 Light / Dark 모드 전환 시 추가 JS 없이 테마가 즉시 동기화됩니다.',
  render: () => (
    <table className="wl-spec-table">
      <thead>
        <tr>
          <th>Dockview 변수</th>
          <th>design-kit 토큰</th>
          <th>역할</th>
        </tr>
      </thead>
      <tbody>
        {MAPPINGS.map(([dv, dd, role]) => (
          <tr key={dv}>
            <td><code>{dv}</code></td>
            <td><code>{dd}</code></td>
            <td>{role}</td>
          </tr>
        ))}
      </tbody>
    </table>
  ),
};

export default page;
