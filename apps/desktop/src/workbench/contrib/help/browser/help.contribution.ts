import './help.css';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { ILayoutService } from '../../../browser/layout';
import { registerHelpTopic } from '../../../common/helpTopics';
import { registerPanel } from '../../../common/views';
import { HelpTab } from './helpTab';

const PANEL = 'help';
const title = '도움말';
export const OpenHelp = defineCommand('help.open');

registerPanel({ type: PANEL, title, icon: 'file', singleton: true, component: HelpTab });
registerAction(OpenHelp, { title, icon: 'help', keybinding: 'F1', when: 'workspaceOpen', menus: [{ id: MenuId.SidebarFooter, order: 1 }, { id: MenuId.AppFile, group: '9_app', order: 2 }] }, async (accessor) => void (await accessor.get(ILayoutService).openTab({ type: PANEL, title })));

registerHelpTopic({
  id: 'workspace', title: '작업 폴더', order: 1,
  lines: ['작업 폴더는 컴퓨터의 보통 폴더입니다. 옵시디언 볼트도 그대로 열 수 있습니다.', '왼쪽 아래의 폴더 이름을 누르면 다른 폴더로 가거나 새로 만듭니다.', '이름 바꾸기, 옮기기, 목록에서 빼기는 같은 메뉴의 「작업 폴더 관리」에 있습니다. 옮겨도 대화와 마킹은 이어집니다.', '쓴 글은 저절로 저장됩니다. Ctrl+S는 지금 문서의 버전을 이력에 남기는 일입니다.', '왼쪽의 「변경 사항」에는 마지막 커밋에서 바뀐 파일이 모입니다. 「커밋」을 누르면 작업 폴더 전체의 지금 모습이 새 기준이 됩니다.'],
});
registerHelpTopic({
  id: 'links', title: '문서 잇기', order: 2,
  lines: ['[[ 를 치면 이을 문서를 고릅니다.', '오른쪽 「연결」에서 이 문서를 이은 문서와 끊긴 링크를 봅니다.', '문서의 이름을 바꾸거나 옮기면 그 문서를 이은 링크도 함께 고칩니다. 설정에서 끌 수 있습니다.'],
});
registerHelpTopic({
  id: 'sources', title: '자료', order: 3,
  lines: ['PDF와 그림은 왼쪽 파일 목록에서 열고, 원문 위에 바로 마킹합니다.', '작업 폴더 밖의 파일은 오른쪽 「자료」에 끌어다 놓습니다. 원래 파일은 건드리지 않고 사본을 둡니다.'],
});
