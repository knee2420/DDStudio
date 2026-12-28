import { listen } from '../../../base/browser/dom';
import { Disposable } from '../../../base/common/lifecycle';
import { ICommandService } from '../../commands/common/commands';
import { IContextKeyService } from '../../contextkey/common/contextkey';
import { windowContributions } from '../../instantiation/common/contributions';
import { keybindingRegistry, normalizeKeys } from '../common/keybinding';

const isMac = navigator.platform.startsWith('Mac');

function keysOf(event: KeyboardEvent): string {
  // 한글 자판이어도 같은 자리의 영문 글쇠로 본다
  const letter = /^Key([A-Z])$/.exec(event.code)?.[1] ?? /^Digit(\d)$/.exec(event.code)?.[1];
  const mod = isMac ? event.metaKey : event.ctrlKey;
  return normalizeKeys([mod && 'mod', event.altKey && 'alt', event.shiftKey && 'shift', letter ?? event.key].filter(Boolean).join('+'));
}

/** 키를 듣고 command를 부른다 */
class KeybindingService extends Disposable {
  constructor(commands: ICommandService, contextKeys: IContextKeyService) {
    super();
    this.register(
      listen(
        window,
        'keydown',
        (event) => {
          if (event.isComposing || event.repeat) return;
          const found = keybindingRegistry.find(keysOf(event)).find(({ when }) => contextKeys.matches(when));
          if (!found) return;
          event.preventDefault();
          event.stopPropagation();
          commands.runById(found.command);
        },
        { capture: true },
      ),
    );
  }
}
windowContributions.register('keybinding', KeybindingService, [ICommandService, IContextKeyService]);
