import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Tabs } from 'design-kit/core/layout/tabs';
import { useMemo, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../browser/icons';
import { PlanNotice } from '../../../browser/planNotice';
import { ITemplatesService, OpenTemplateAuthor, OpenTemplateHub, OpenTemplates, type TemplateInfo } from '../common/templates';

type SourceFilter = 'all' | 'builtin' | 'workspace';

/** 좌측 활동 표시줄(order: 4)에 연결되는 템플릿 탐색 패널 */
export function TemplatesSidebar() {
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  const service = useService(ITemplatesService);
  const commands = useService(ICommandService);
  const kits = useObservable(service.kits);
  const selectedId = useObservable(service.selectedId);
  const recentIds = useObservable(service.recentIds);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SourceFilter>('all');

  const allTemplates = useMemo(() => (kits ?? []).flatMap((kit) => kit.templates), [kits]);
  const recent = useMemo(() => recentIds.map((id) => allTemplates.find((t) => t.id === id)).filter((t): t is TemplateInfo => t !== undefined), [recentIds, allTemplates]);

  const filteredKits = useMemo(() => {
    if (!kits) return [];
    const q = query.trim().toLowerCase();
    return kits
      .map((kit) => ({
        ...kit,
        templates: kit.templates.filter((t) => {
          if (filter !== 'all' && t.source !== filter) return false;
          if (!q) return true;
          return (
            t.title.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q) ||
            kit.title.toLowerCase().includes(q) ||
            t.tags.some((tag) => tag.toLowerCase().includes(q))
          );
        }),
      }))
      .filter((kit) => kit.templates.length > 0);
  }, [kits, query, filter]);

  if (!entitlements.has('templates')) {
    return <PlanNotice feature="templates" detail="회의록, 보고서, 설계서 등 틀로 문서를 만들고 작업 폴더의 내 틀도 관리합니다." />;
  }
  if (!kits) return <div className="app-empty"><Spinner label="틀 읽는 중" /></div>;

  const pick = (templateId: string) => {
    void commands.run(OpenTemplates, { templateId, mode: 'use' });
  };

  return (
    <div className="app-tpl-sidebar">
      <div className="app-tpl-sidebar-top">
        <div className="app-tpl-sidebar-actions">
          <Button size="xs" variant="subtle" onClick={() => void commands.run(OpenTemplateHub)}>
            <Icon name="grid" size={12} /> 허브 열기
          </Button>
          <Button size="xs" variant="outline" onClick={() => void commands.run(OpenTemplateAuthor)}>
            <Icon name="plus" size={12} /> 새 틀
          </Button>
        </div>
        <Input value={query} placeholder="틀 검색…" aria-label="틀 검색" onChange={(event) => setQuery(event.target.value)} />
        <Tabs value={filter} onValueChange={(next: typeof filter) => setFilter(next)}>
          <Tabs.List variant="pill" size="sm" className="app-tpl-filter" aria-label="틀 출처">
            {([['all', '전체'], ['builtin', '기본'], ['workspace', '내 틀']] as const).map(([id, label]) => (
              <Tabs.Tab key={id} value={id}>{label}</Tabs.Tab>
            ))}
            <Tabs.Indicator />
          </Tabs.List>
        </Tabs>
      </div>

      <div className="app-tpl-sidebar-list">
        {recent.length > 0 && !query.trim() && filter === 'all' && (
          <section className="app-tpl-group" aria-label="최근 쓴 틀">
            <h4>최근 쓴 틀</h4>
            {recent.map((item) => (
              <Pressable key={`recent-${item.id}`} variant="row" className="app-tpl-item" aria-pressed={selectedId === item.id} onClick={() => pick(item.id)}>
                <span className="app-tpl-item-head">
                  <strong>{item.title}</strong>
                  {item.source === 'workspace' && <span className="app-tpl-pill">내 틀</span>}
                </span>
                <small>{item.description}</small>
              </Pressable>
            ))}
          </section>
        )}

        {filteredKits.length === 0 ? (
          <p className="app-empty">{filter === 'workspace' ? '작업 폴더에 만든 틀이 없습니다. 위 「새 틀」로 만들 수 있습니다.' : '맞는 틀이 없습니다'}</p>
        ) : (
          filteredKits.map((kit) => (
            <section key={kit.id} className="app-tpl-group" aria-label={kit.title}>
              <h4>{kit.title}</h4>
              {kit.templates.map((item) => (
                <Pressable key={item.id} variant="row" className="app-tpl-item" aria-pressed={selectedId === item.id} onClick={() => pick(item.id)}>
                  <span className="app-tpl-item-head">
                    <strong>{item.title}</strong>
                    {item.source === 'workspace' && <span className="app-tpl-pill">내 틀</span>}
                  </span>
                  <small>{item.description}</small>
                </Pressable>
              ))}
            </section>
          ))
        )}
      </div>
    </div>
  );
}
