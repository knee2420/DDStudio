import { Kbd } from 'design-kit/core/display/kbd';
import { Button } from 'design-kit/core/inputs/button';
import { dispatchWorkspaceCommand, WORKSPACE_COMMANDS } from '../../src/index';
import type { WorkspacePageMeta } from '../page';

const page: WorkspacePageMeta = {
  group: 'common',
  order: 4,
  title: 'Commands & Keybindings',
  layer: 'common',
  exportPath: "import { WORKSPACE_COMMANDS, dispatchWorkspaceCommand } from 'workspace-layout';",
  docsUrl: 'https://github.com/jamiebuilds/tinykeys',
  description: '명령 팔레트 · 메뉴 · tinykeys 단축키 · 에이전트 도구에서 동일 ID로 호출하는 워크스페이스 명령 레지스트리입니다.',
  render: (log) => (
    <table className="wl-spec-table">
      <thead>
        <tr>
          <th>ID</th>
          <th>이름</th>
          <th>단축키</th>
          <th>설명</th>
          <th>실행</th>
        </tr>
      </thead>
      <tbody>
        {WORKSPACE_COMMANDS.map((cmd) => (
          <tr key={cmd.id}>
            <td><code>{cmd.id}</code></td>
            <td>{cmd.title}</td>
            <td>{cmd.shortcut ? <Kbd>{cmd.shortcut}</Kbd> : '-'}</td>
            <td>{cmd.description}</td>
            <td>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  const ok = dispatchWorkspaceCommand(
                    cmd.id,
                    { hasActiveTab: true, canReopenClosedTab: true, groupCount: 2 },
                    { [cmd.id]: () => log(`Dispatched command: ${cmd.id}`) },
                  );
                  if (!ok) log(`Blocked command: ${cmd.id}`);
                }}
              >
                테스트
              </Button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ),
};

export default page;
