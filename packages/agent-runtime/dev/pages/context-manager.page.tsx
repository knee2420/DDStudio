import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Progress } from 'design-kit/core/display/progress';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import { Tabs } from 'design-kit/core/layout/tabs';
import { Layers, Pin, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ContextItem, ContextPack } from '../../src/index';
import { createSampleContextManager, SAMPLE_CONTEXT_ITEMS, SAMPLE_HISTORY } from '../fixtures';

function ContextManagerDemo({ log }: { log: (message: string) => void }) {
  const manager = useMemo(() => createSampleContextManager(), []);
  const [items, setItems] = useState<ContextItem[]>([...SAMPLE_CONTEXT_ITEMS]);
  const [enabledIds, setEnabledIds] = useState<Set<string>>(() => new Set(SAMPLE_CONTEXT_ITEMS.map((i) => i.id)));
  const [maxTokens, setMaxTokens] = useState(520);
  const [historyTurns, setHistoryTurns] = useState(SAMPLE_HISTORY.length);
  const [customKindName, setCustomKindName] = useState('canvas_diagram');
  const [pack, setPack] = useState<ContextPack | null>(null);
  const [resolverVersion, setResolverVersion] = useState(0);

  useEffect(() => {
    const activeItems = items.filter((item) => enabledIds.has(item.id));
    const history = Array.from({ length: historyTurns }, (_, idx) => {
      const base = SAMPLE_HISTORY[idx % SAMPLE_HISTORY.length]!;
      return { ...base, id: `h-${idx + 1}`, text: idx >= SAMPLE_HISTORY.length ? `${base.text} (추가 턴 #${idx + 1})` : base.text };
    });
    let alive = true;
    void manager
      .assemble({
        systemPrompt: '# Main Orchestrator\n항상 근거와 함께 간결하게 답하고 계약 경계를 지킨다.',
        items: activeItems,
        history,
        budget: { maxTokens, reserveOutputTokens: 120 },
      })
      .then((next) => {
        if (alive) setPack(next);
      });
    return () => {
      alive = false;
    };
  }, [manager, items, enabledIds, maxTokens, historyTurns, resolverVersion]);

  const toggleItem = (id: string) => {
    setEnabledIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const togglePin = (id: string) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, pinned: !item.pinned } : item)));
  };

  const addCustomResolver = () => {
    const kind = customKindName.trim().replace(/\s+/g, '_');
    if (!kind) return;
    manager.registerResolver({
      kind,
      label: `신규 확장 (${kind})`,
      description: '런타임에 동적으로 등록된 신규 ContextResolver',
      resolve: (item) => ({
        content: `[동적 등록 리졸버: ${kind}] ${item.title} — 노드 14개 · 엣지 22개 · 활성 선택 영역 반영됨.`,
      }),
    });
    const newId = `ctx-custom-${Date.now()}`;
    const newItem: ContextItem = { id: newId, kind, role: 'reference', title: `${kind} 활성 컨텍스트`, priority: 90, stable: false };
    setItems((prev) => [newItem, ...prev]);
    setEnabledIds((prev) => new Set(prev).add(newId));
    setResolverVersion((v) => v + 1);
    log(`신규 ContextResolver 「${kind}」 등록 및 조립 완료`);
  };

  const budgetRatio = pack && pack.budgetTokens > 0 ? Math.min(100, Math.round((pack.totalTokens / pack.budgetTokens) * 100)) : 0;
  const cachePct = pack ? Math.round(pack.cachePlan.estimatedCacheRatio * 100) : 0;

  return (
    <div className="ar-stack">
      <Card variant="panel">
        <Card.Header>
          <div className="ar-head">
            <Card.Title className="ar-title-icon"><Layers size={15} /> 토큰 예산 · 압축 · 동적 Context 확장</Card.Title>
            <Badge variant="accent">등록된 Resolver {manager.listResolvers().length}종</Badge>
          </div>
        </Card.Header>
        <Card.Content>
          <div className="ar-stack">
            <div className="db-row">
              <label className="ar-muted">
                최대 예산 ({maxTokens} tok)
                <input type="range" min={220} max={1400} step={40} value={maxTokens} onChange={(e) => setMaxTokens(Number(e.target.value))} />
              </label>
              <label className="ar-muted">
                대화 이력 ({historyTurns}턴)
                <input type="range" min={0} max={16} step={2} value={historyTurns} onChange={(e) => setHistoryTurns(Number(e.target.value))} />
              </label>
              <input className="ar-input" value={customKindName} onChange={(e) => setCustomKindName(e.target.value)} placeholder="신규 context kind" />
              <Button size="sm" variant="primary" onClick={addCustomResolver}><Plus size={13} /> 신규 Context 종류 등록</Button>
            </div>

            <div className="ar-split">
              <Progress.Root value={budgetRatio}>
                <div className="ar-head">
                  <Progress.Label>예산 사용률 ({pack ? `${pack.totalTokens} / ${pack.budgetTokens} tok` : '-'})</Progress.Label>
                  <Progress.Value />
                </div>
                <Progress.Track><Progress.Indicator /></Progress.Track>
              </Progress.Root>
              <Progress.Root value={cachePct}>
                <div className="ar-head">
                  <Progress.Label>프롬프트 캐시 가능 비율 (Stable Prefix)</Progress.Label>
                  <Progress.Value />
                </div>
                <Progress.Track><Progress.Indicator /></Progress.Track>
              </Progress.Root>
            </div>

            <dl className="ar-metrics">
              <div><dt>포함 / 축약 / 제외</dt><dd>{pack ? `${pack.entries.filter((e) => e.status === 'included').length} / ${pack.entries.filter((e) => e.status === 'truncated').length} / ${pack.droppedIds.length}` : '-'}</dd></div>
              <div><dt>압축된 과거 턴</dt><dd>{pack ? `${pack.compactedHistoryCount}턴` : '-'}</dd></div>
              <div><dt>Stable Prefix</dt><dd>{pack?.cachePlan.stablePrefixTokens ?? 0} tok</dd></div>
              <div><dt>Volatile Suffix</dt><dd>{pack?.cachePlan.volatileSuffixTokens ?? 0} tok</dd></div>
            </dl>
          </div>
        </Card.Content>
      </Card>

      <Tabs.Root defaultValue="sources">
        <Tabs.List variant="line">
          <Tabs.Tab value="sources">소스 관리 & 예산 진단</Tabs.Tab>
          <Tabs.Tab value="stable">Stable Prefix (캐시 영역 · {pack?.cachePlan.stablePrefixTokens ?? 0} tok)</Tabs.Tab>
          <Tabs.Tab value="volatile">Volatile Suffix (실시간 편집 · {pack?.cachePlan.volatileSuffixTokens ?? 0} tok)</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="sources">
          <div className="ar-split">
            <Card variant="outlined">
              <Card.Header><Card.Title>컨텍스트 소스 (켜기/끄기 · Pin)</Card.Title></Card.Header>
              <Card.Content>
                <table className="ar-table">
                  <thead><tr><th>선택</th><th>kind</th><th>제목</th><th>우선</th><th>Pin</th></tr></thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td><input type="checkbox" checked={enabledIds.has(item.id)} onChange={() => toggleItem(item.id)} /></td>
                        <td><Badge variant="neutral">{item.kind}</Badge></td>
                        <td>{item.title}<div className="ar-muted">{item.role}{item.stable ? ' · cacheable' : ''}</div></td>
                        <td>{item.priority}</td>
                        <td>
                          <Button size="xs" variant={item.pinned ? 'primary' : 'ghost'} onClick={() => togglePin(item.id)}>
                            <Pin size={12} /> {item.pinned ? 'Pinned' : 'Pin'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card.Content>
            </Card>

            <Card variant="outlined">
              <Card.Header><Card.Title>조립 진단 (ContextPack)</Card.Title></Card.Header>
              <Card.Content>
                <table className="ar-table">
                  <thead><tr><th>항목</th><th>상태</th><th>토큰</th><th>구간</th></tr></thead>
                  <tbody>
                    {(pack?.entries ?? []).map((entry) => (
                      <tr key={entry.id}>
                        <td>{entry.title}{entry.reason && <div className="ar-muted">{entry.reason}</div>}</td>
                        <td>
                          <Badge variant={entry.status === 'included' ? 'success' : entry.status === 'truncated' ? 'warning' : 'danger'}>
                            {entry.status}
                          </Badge>
                        </td>
                        <td>{entry.tokens}/{entry.originalTokens}</td>
                        <td>{entry.stable ? 'Stable' : 'Volatile'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card.Content>
            </Card>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="stable">
          <pre className="db-pre db-pre-tall">{pack?.renderedSystem || '없음'}</pre>
        </Tabs.Panel>

        <Tabs.Panel value="volatile">
          <pre className="db-pre db-pre-tall">{pack?.renderedContext || '없음'}</pre>
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}

export default {
  group: '기능별 보기',
  order: 2,
  title: '1) Context Manager',
  badge: 'design-kit',
  exportPath: 'agent-runtime',
  description: 'IDE 급 이상의 확장형 ContextResolver 레지스트리, 토큰 예산 배분(축약/제외), 대화 이력 Compaction, 프롬프트 캐시 Stable Prefix 계획을 확인합니다.',
  spec: [
    { name: 'createContextManager', type: '(resolvers) => ContextManager', description: 'kind별 ContextResolver를 등록하고 병렬 해석·예산 배분·캐시 계획을 수행한다' },
    { name: 'registerResolver', type: '(resolver) => () => void', description: '신규 컨텍스트 종류를 코어 수정 없이 런타임에 등록한다' },
  ],
  render: (log) => <ContextManagerDemo log={log} />,
} satisfies BookPage;
