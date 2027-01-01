import './noteGraph.css';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { z } from 'zod';
import { useObservable } from '../../../../base/browser/useObservable';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { defineSetting, ISettingsService } from '../../../../platform/settings/common/settings';
import { Icon } from '../../../browser/icons';
import { ILayoutService } from '../../../browser/layout';
import { PlanNotice } from '../../../browser/planNotice';
import { registerDocumentSideSection, type DocumentSideProps } from '../../../common/documentSides';
import { registerPanel } from '../../../common/views';
import { IEditorService } from '../../../services/editor/common/editorService';
import { SCAFFOLD_SIDE } from '../../scaffold/common/scaffold';
import { NOTE_GRAPH_PANEL, ShowNoteGraph } from '../common/noteGraph';
import { GraphPane } from './graphPane';

const GraphSetting = defineSetting({ key: 'noteGraph.small', title: '목차 위의 그래프', schema: z.object({ open: z.boolean(), all: z.boolean() }), initial: { open: true, all: false } });

/** 목차 위의 작은 그래프. 지금 문서의 둘레나 전체 */
function SmallGraph({ model }: DocumentSideProps) {
  const commands = useService(ICommandService);
  const settings = useService(ISettingsService);
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  const { open, all } = useObservable(settings.observe(GraphSetting));
  if (!entitlements.has('noteGraph')) return null;
  return (
    <section className="app-graph-small" aria-label="그래프">
      <header>
        <Button size="xs" variant="ghost" aria-expanded={open} onClick={() => settings.set(GraphSetting, { open: !open, all })}><Icon name="chevron-right" size={11} /> 그래프</Button>
        <Button size="xs" variant="ghost" title="둘레와 전체 바꾸기" onClick={() => settings.set(GraphSetting, { open: true, all: !all })}>{all ? '전체' : '둘레'}</Button>
        <IconButton label="그래프 크게 보기" title="크게 보기" onClick={() => commands.run(ShowNoteGraph)}><Icon name="external" size={12} /></IconButton>
      </header>
      {open && <GraphPane current={model.uri} depth={all ? null : 1} zoom={0.8} />}
    </section>
  );
}
registerDocumentSideSection({ side: SCAFFOLD_SIDE, id: 'graph', component: SmallGraph });

function GraphTab() {
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  // 이 탭을 보는 동안에는 지금 문서가 없다. 마지막에 본 것을 쓴다
  const last = useObservable(useService(IEditorService).recent)[0] ?? null;
  const [around, setAround] = useState(false);
  const [resetCount, setResetCount] = useState(0);
  if (!entitlements.has('noteGraph')) return <PlanNotice feature="noteGraph" detail="문서와 자료가 어떻게 이어졌는지 한눈에 봅니다." />;
  return (
    <div className="app-graph-tab">
      <header>
        <Button size="xs" variant={around ? 'ghost' : 'subtle'} aria-pressed={!around} onClick={() => setAround(false)}>전체</Button>
        <Button size="xs" variant={around ? 'subtle' : 'ghost'} aria-pressed={around} disabled={last === null} onClick={() => setAround(true)}>지금 문서의 둘레</Button>
        <Button size="xs" variant="ghost" onClick={() => setResetCount(resetCount + 1)}>처음 자리로</Button>
        <small>끌어서 옮기고, 휠로 크게 봅니다. 점을 누르면 문서가 열립니다</small>
      </header>
      <GraphPane current={last} depth={around ? 2 : null} resetCount={resetCount} />
    </div>
  );
}
registerPanel({ type: NOTE_GRAPH_PANEL, title: '그래프', icon: 'inspect', singleton: true, component: GraphTab });
registerAction(ShowNoteGraph, { title: '그래프 보기', icon: 'graph', feature: 'noteGraph', when: 'workspaceOpen', keybinding: 'Ctrl+Shift+G', menus: [{ id: MenuId.AppView, group: '3_graph', order: 1 }, { id: MenuId.Ribbon, group: '2_graph', order: 1 }] }, (accessor) => void accessor.get(ILayoutService).openTab({ type: NOTE_GRAPH_PANEL, title: '그래프' }));
