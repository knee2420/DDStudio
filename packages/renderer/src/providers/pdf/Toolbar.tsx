import { useHistoryState } from '@embedpdf/react/history';
import { useInteraction, useInteractionState } from '@embedpdf/react/interaction';
import { useStage, useStageSettings, useStageState } from '@embedpdf/react/stage';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Toolbar as Bar } from 'design-kit/core/layout/toolbar';
import {
  BookOpen, Moon, ChevronLeft, ChevronRight, Circle, EyeOff, Hand, Highlighter, Minus, MousePointer2, MoveHorizontal, PanelLeft, Pencil, Plus, Redo2, Save, Square, StickyNote, Strikethrough, Type, Underline, Undo2, type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ViewProps } from '../../contract/types';
import { useMessages } from '../../parts/messages';
import type { GoTo, Run } from './useSession';

type Tool = { label: string; icon: LucideIcon; run: () => void; disabled?: boolean; pressed?: boolean };

function Group({ tools }: { tools: Tool[] }) {
  return (
    <div className="renderer-tools">
      {tools.map(({ label, icon: Icon, run, disabled, pressed }) => (
        <Bar.Item key={label} render={<Button size="sm" variant={pressed ? 'subtle' : 'ghost'} aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={run} />}><Icon size={16} /></Bar.Item>
      ))}
    </div>
  );
}

function PageInput({ page, count, goTo }: { page: number; count: number; goTo: GoTo }) {
  const m = useMessages();
  const [text, setText] = useState(String(page));
  useEffect(() => setText(String(page)), [page]);
  const commit = () => {
    const next = Number(text);
    if (Number.isInteger(next) && next >= 1 && next <= count) goTo({ page: next });
    else setText(String(page));
  };
  return (
    <form className="renderer-page" onSubmit={(event) => { event.preventDefault(); commit(); }}>
      <Bar.Input render={<Input variant="plain" />} inputMode="numeric" aria-label={m.pageNumber} value={text} onChange={(event) => setText(event.target.value)} onBlur={() => setText(String(page))} />
      {/* 번호가 길어져도 도구 막대의 줄이 바뀌지 않게 가장 긴 폭을 잡아 둔다 */}
      <span aria-live="polite" style={{ minWidth: `${String(count).length * 2 + 3}ch` }}>{page} / {count}</span>
    </form>
  );
}

export function Toolbar({ run, goTo, panelOpen, togglePanel, isDark, toggleDark, editable, onSave }: { run: Run; goTo: GoTo; panelOpen: boolean; togglePanel: () => void; isDark: boolean; toggleDark: () => void } & Pick<ViewProps, 'editable' | 'onSave'>) {
  const m = useMessages();
  const stage = useStage();
  const { currentPageIndex, pageCount, zoomLevel } = useStageState();
  const isSpread = useStageSettings((settings) => settings.spread) !== 'none';
  const interaction = useInteraction();
  const activeTool = useInteractionState((state) => state.activeToolId);
  const { canUndo, canRedo } = useHistoryState();
  const home = interaction.getDefaultToolId();
  const tool = (id: string, label: string, icon: LucideIcon): Tool => ({ label, icon, pressed: activeTool === id, run: () => interaction.activateTool(activeTool === id ? home : id) });
  return (
    <Bar variant="bar" className="renderer-toolbar" aria-label={m.toolbar}>
      <Group tools={[
        { label: m.panel, icon: PanelLeft, pressed: panelOpen, run: togglePanel },
        { label: m.previous, icon: ChevronLeft, run: () => stage.previousPage(), disabled: currentPageIndex <= 0 },
        { label: m.next, icon: ChevronRight, run: () => stage.nextPage(), disabled: currentPageIndex >= pageCount - 1 },
      ]} />
      <PageInput page={currentPageIndex + 1} count={pageCount} goTo={goTo} />
      <Group tools={[
        { label: m.zoomOut, icon: Minus, run: () => stage.zoomOut() },
        { label: m.zoomIn, icon: Plus, run: () => stage.zoomIn() },
        { label: m.fitWidth, icon: MoveHorizontal, run: () => stage.fitWidth() },
        { label: m.twoPages, icon: BookOpen, pressed: isSpread, run: () => { stage.updateSettings({ spread: isSpread ? 'none' : 'odd' }); stage.fitWidth(); } },
        { label: m.darkPaper, icon: Moon, pressed: isDark, run: toggleDark },
      ]} />
      <span className="renderer-zoom">{Math.round(zoomLevel * 100)}%</span>
      <Group tools={[{ ...tool(home, m.selectTool, MousePointer2), run: () => interaction.activateDefaultTool() }, tool('pan', m.panTool, Hand)]} />
      {editable && (
        <>
          <Group tools={[
            tool('highlight', m.kind_highlight, Highlighter),
            tool('underline', m.kind_underline, Underline),
            tool('strikeout', m.kind_strikeout, Strikethrough),
            tool('note', m.kind_note, StickyNote),
            tool('free-text', m.kind_text, Type),
            tool('square', m.kind_box, Square),
            tool('circle', m.circle, Circle),
            tool('ink', m.kind_ink, Pencil),
            tool('redact', m.kind_redaction, EyeOff),
          ]} />
          <Group tools={[
            { label: m.undo, icon: Undo2, disabled: !canUndo, run: () => void run('undo', {}) },
            { label: m.redo, icon: Redo2, disabled: !canRedo, run: () => void run('redo', {}) },
            ...(onSave ? [{ label: m.save, icon: Save, run: () => void run('save', {}).then((out) => out && onSave(out.bytes)) }] : []),
          ]} />
        </>
      )}
    </Bar>
  );
}
