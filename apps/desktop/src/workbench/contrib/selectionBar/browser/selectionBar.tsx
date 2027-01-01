import { Toolbar } from 'design-kit/core/layout/toolbar';
import { useEffect, useState } from 'react';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { MenuId } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { keysLabel } from '../../../../platform/keybinding/common/keybinding';
import { Icon } from '../../../browser/icons';
import { isMac, PlanLock, useMenuActions } from '../../../browser/menuItems';

const MIN = 2;
const GAP = 8;
interface Picked {
  words: number;
  top: number;
  left: number;
}

/** 지금 이 문서에서 고른 글. 다 고른 뒤에 잰다 */
function usePicked({ view }: DocumentLayerProps): [Picked | null, (picked: Picked | null) => void] {
  const [picked, setPicked] = useState<Picked | null>(null);
  useEffect(() => {
    let frame = 0;
    let isDown = false;
    const measure = () => {
      frame = 0;
      const selected = document.getSelection();
      const text = selected?.toString().trim() ?? '';
      const editor = view.element.querySelector('.bn-editor, .dd-outline');
      // 블록 메뉴(Markdown·Outline) 또는 마퀴 블록 선택 중에는 덮지 않는다
      const hasOpenMenu = Boolean(
        document.querySelector(
          '.bn-menu-dropdown, .dd-menu-popup, .dd-side-menu[data-menu-open="true"], [data-block-selected="true"], .dd-editor-marquee, .dd-outline-marquee',
        ),
      );
      if (isDown || hasOpenMenu || !selected || selected.rangeCount === 0 || text.length < MIN || !editor?.contains(selected.anchorNode) || !editor.contains(selected.focusNode)) return setPicked(null);
      const box = selected.getRangeAt(0).getBoundingClientRect();
      if (box.width === 0) return setPicked(null);
      const own = view.element.getBoundingClientRect();
      // 위에는 편집기의 글자 모양 막대가 뜨므로 아래에
      const top = box.bottom - own.top + view.element.scrollTop + GAP;
      const left = Math.max(12, Math.min(box.left - own.left, own.width - 420));
      setPicked({ words: text.split(/\s+/).length, top, left });
    };
    const schedule = () => void (frame ||= requestAnimationFrame(measure));
    const down = ({ target }: MouseEvent) => {
      if (!(target as Element).closest('.app-selection-bar')) isDown = true;
      if ((target as Element).closest('.bn-side-menu')) setPicked(null);
    };
    const up = () => {
      isDown = false;
      schedule();
    };
    document.addEventListener('selectionchange', schedule);
    document.addEventListener('mousedown', down);
    document.addEventListener('mouseup', up);
    const layout = view.onDidLayout(schedule);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', schedule);
      document.removeEventListener('mousedown', down);
      document.removeEventListener('mouseup', up);
      layout.dispose();
    };
  }, [view]);
  useEffect(() => {
    if (!picked) return;
    const close = (event: KeyboardEvent) => event.key === 'Escape' && setPicked(null);
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [picked]);
  return [picked, setPicked];
}

/** 고른 글 아래의 막대. 무엇이 놓일지는 `MenuId.DocumentSelection`에 등록한 기능이 정한다 */
export function SelectionBar(props: DocumentLayerProps) {
  const commands = useService(ICommandService);
  const [picked, setPicked] = usePicked(props);
  const actions = useMenuActions(MenuId.DocumentSelection).flat();
  if (!picked || actions.length === 0) return null;
  return (
    <Toolbar className="app-selection-bar" aria-label="고른 글" style={{ top: picked.top, left: picked.left }} onMouseDown={(event) => event.preventDefault()}>
      {actions.map(({ action, enabled, locked }) => (
        <Toolbar.Button
          key={action.id}
          disabled={!enabled}
          title={action.keybinding ? `${action.title} (${keysLabel(action.keybinding, isMac)})` : action.title}
          onClick={() => {
            commands.runById(action.id);
            if (!locked) setPicked(null);
          }}
        >
          <Icon name={action.icon} size={13} />
          {action.title}
          {locked && <PlanLock />}
        </Toolbar.Button>
      ))}
      <small>{picked.words}단어</small>
    </Toolbar>
  );
}
