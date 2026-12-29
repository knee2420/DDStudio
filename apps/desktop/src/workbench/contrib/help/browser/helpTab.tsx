import { Kbd } from 'design-kit/core/display/kbd';
import { Button } from 'design-kit/core/inputs/button';
import { getPaletteActions } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { keysLabel } from '../../../../platform/keybinding/common/keybinding';
import { product } from '../../../../platform/product/common/product';
import { isMac } from '../../../browser/menuItems';
import { getHelpTopics } from '../../../common/helpTopics';
import { getWalkthroughs, StartWalkthrough } from '../../walkthrough/common/walkthroughs';

/** 쓰는 법과 단축키. 단축키는 등록된 명령에서 모으므로 늘 실제와 같다 */
export function HelpTab() {
  const commands = useService(ICommandService);
  const actions = [...getPaletteActions()].sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  const withKeys = actions.filter((action) => action.keybinding);
  const rest = actions.filter((action) => !action.keybinding);
  return (
    <div className="app-help">
      <h2>{product.nameLong} 도움말</h2>
      <p>{getWalkthroughs().map(({ id, title }) => <Button key={id} size="sm" variant="outline" onClick={() => commands.run(StartWalkthrough, { id })}>{title} 보기</Button>)}</p>
      {getHelpTopics().map(({ id, title, lines }) => (
        <section key={id}>
          <h3>{title}</h3>
          <ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul>
        </section>
      ))}
      <section aria-label="단축키">
        <h3>단축키</h3>
        <dl>{withKeys.map(({ id, title, keybinding }) => <div key={id}><dt>{title}</dt><dd><Kbd>{keysLabel(keybinding!, isMac)}</Kbd></dd></div>)}</dl>
      </section>
      <section aria-label="그 밖의 명령">
        <h3>그 밖의 명령</h3>
        <p>명령 팔레트에서 이름으로 찾아 씁니다</p>
        <p>{rest.map(({ title }) => title).join(' · ')}</p>
      </section>
    </div>
  );
}
