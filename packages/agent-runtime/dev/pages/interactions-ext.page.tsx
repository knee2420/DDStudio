import { createConversation, type AgentPort, type AgentUiEvent } from 'agent-ui';
import { AgentThread, AgentUiProvider, TaskPanel } from 'agent-ui/react';
import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import { Tabs } from 'design-kit/core/layout/tabs';
import { MessageSquarePlus, Play, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import {
  BUILTIN_INTERACTIONS,
  createAgentRuntime,
  createInteractionBridge,
  createInteractionRegistry,
  defineInteraction,
  type AgentRun,
} from '../../src/index';
import { createScriptedProvider } from '../../src/providers/scripted/index';
import { toAgentUiEvent } from '../studio';

function InteractionsExtDemo({ log }: { log: (message: string) => void }) {
  const registry = useMemo(() => createInteractionRegistry(BUILTIN_INTERACTIONS), []);
  const bridge = useMemo(() => createInteractionBridge(registry), [registry]);
  const [tick, setTick] = useState(0);
  const [customAdded, setCustomAdded] = useState(false);
  const customRef = useRef(false);
  customRef.current = customAdded;
  const runRef = useRef<AgentRun | null>(null);

  useEffect(() => bridge.subscribe(() => setTick((t) => t + 1)), [bridge]);
  void tick;

  const conversation = useMemo(() => {
    const port: AgentPort = {
      run(prompt) {
        const provider = createScriptedProvider([
          { thought: ['문서를 검토하며 근거(Evidence)와 확인 위치(Mark)를 발행합니다.'], delayMs: 60 },
          { text: ['### 1. 근거(Evidence) 비차단 발행\n- `cancellationTree.ts`의 자식 취소 전파 로직을 검증했습니다.\n\n'], delayMs: 60 },
          {
            interaction: {
              kind: 'evidence',
              payload: {
                claimId: 'CLM-01',
                claim: '부모 취소 시 자식 AbortSignal이 모두 중단된다',
                sourceUri: 'src/orchestration/cancellationTree.ts#L19',
                excerpt: 'for (const childId of children.get(id) ?? []) cancelNode(childId);',
                confidence: 0.98,
              },
            },
          },
          { text: ['### 2. 문서 위치 짚기(Mark) 응답 대기\n- 아래 알림 카드에서 수락/수정/무시를 선택하면 이어서 진행합니다.\n\n'], delayMs: 60 },
          {
            interaction: {
              kind: 'mark',
              payload: {
                uri: 'docs/runtime-spec.md',
                range: 'L42-L48',
                label: 'Graceful Stop 시 진행 중 도구 완료 후 종료로 확정할까요?',
                severity: 'question',
              },
            },
          },
          ...(customRef.current
            ? [
                { text: ['### 3. 동적 등록된 커스텀 인터랙션(checklist) 실행\n'], delayMs: 60 },
                { interaction: { kind: 'checklist', payload: { items: ['타입 체크 통과', '경계 규칙 통과', '테스트 통과'] } } },
              ]
            : []),
          { text: ['**모든 인터랙션 응답을 반영해 작업을 완료했습니다.**'], delayMs: 60 },
        ]);
        const runtime = createAgentRuntime({ providers: [provider] });
        const sessionId = `ix-${Date.now()}`;
        const run = runtime.run({
          providerId: 'scripted',
          sessionId,
          prompt,
          requestInteraction: (kind, payload) => bridge.emit(sessionId, kind, payload),
        });
        runRef.current = run;
        return {
          events: (async function* (): AsyncGenerator<AgentUiEvent> {
            for await (const ev of run.events) {
              const uiEv = toAgentUiEvent(ev);
              if (uiEv) yield uiEv;
            }
            runRef.current = null;
          })(),
          cancel: () => run.cancel(),
        };
      },
    };
    return createConversation(port);
  }, [bridge]);

  const registerChecklistExtension = () => {
    registry.register(
      defineInteraction({
        kind: 'checklist',
        title: '배포 전 체크리스트 (동적 등록 확장)',
        description: '신규 도메인 사양을 코어 수정 없이 런타임에 추가한 예시',
        blocking: true,
        payloadSchema: z.object({ items: z.array(z.string()) }),
        responseSchema: z.object({ checkedCount: z.number(), approved: z.boolean() }),
      }),
    );
    setCustomAdded(true);
    log('신규 InteractionExtension 「checklist」 동적 등록 완료');
    setTick((t) => t + 1);
  };

  const pending = bridge.pending();
  const history = bridge.history();

  return (
    <div className="ar-stack">
      <Card variant="panel">
        <Card.Header>
          <div className="ar-head">
            <Card.Title className="ar-title-icon"><MessageSquarePlus size={15} /> 등록된 InteractionExtension ({registry.list().length}종)</Card.Title>
            <div className="db-row">
              <Button size="sm" variant="primary" onClick={() => void conversation.send('Evidence와 Mark 인터랙션을 실행해줘')}>
                <Play size={13} /> 인터랙션 시나리오 실행
              </Button>
              <Button size="sm" variant="outline" disabled={customAdded} onClick={registerChecklistExtension}>
                <Plus size={13} /> {customAdded ? 'checklist 등록됨' : '신규 커스텀 인터랙션 등록'}
              </Button>
            </div>
          </div>
        </Card.Header>
        <Card.Content>
          <div className="ar-chips">
            {registry.list().map((ext) => (
              <Badge key={ext.kind} variant={ext.blocking ? 'accent' : 'neutral'}>
                {ext.kind} · {ext.blocking ? '응답 대기' : '비차단 발행'}
              </Badge>
            ))}
          </div>
        </Card.Content>
      </Card>

      {pending.length > 0 && (
        <div className="ar-stack">
          {pending.map((req) => (
            <div key={req.requestId} className="ar-lane" data-state="waiting_interaction" role="alert">
              <div className="ar-head">
                <strong>대기 중: {req.title} ({req.kind})</strong>
                <Badge variant="warning">에이전트 대기 중</Badge>
              </div>
              <pre className="db-pre">{JSON.stringify(req.payload, null, 2)}</pre>
              <div className="db-row">
                {req.kind === 'mark' && (
                  <>
                    <Button size="sm" variant="primary" onClick={() => { bridge.respond(req.requestId, { action: 'accept', comment: '확정합니다' }); log('Mark: 수락'); }}>수락 (accept)</Button>
                    <Button size="sm" variant="outline" onClick={() => { bridge.respond(req.requestId, { action: 'revise', comment: '예외 케이스 추가' }); log('Mark: 수정 요청'); }}>수정 요청</Button>
                    <Button size="sm" variant="ghost" onClick={() => { bridge.respond(req.requestId, { action: 'dismiss' }); log('Mark: 무시'); }}>무시</Button>
                  </>
                )}
                {req.kind === 'checklist' && (
                  <Button size="sm" variant="primary" onClick={() => { bridge.respond(req.requestId, { checkedCount: 3, approved: true }); log('Checklist: 3/3 승인'); }}>
                    3/3 확인 완료
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => { bridge.cancel(req.requestId); log(`${req.kind} 취소`); }}>취소</Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Tabs.Root defaultValue="thread">
        <Tabs.List variant="line">
          <Tabs.Tab value="thread">실시간 대화 · 도구 카드 (agent-ui)</Tabs.Tab>
          <Tabs.Tab value="history">인터랙션 이력 ({history.length})</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="thread">
          <div className="ar-chat-shell">
            <AgentUiProvider conversation={conversation} language="ko">
              <AgentThread />
              <TaskPanel />
            </AgentUiProvider>
          </div>
        </Tabs.Panel>
        <Tabs.Panel value="history">
          <table className="ar-table">
            <thead><tr><th>종류</th><th>상태</th><th>내용 / 응답</th></tr></thead>
            <tbody>
              {history.map((item) => (
                <tr key={item.requestId}>
                  <td><Badge variant="neutral">{item.kind}</Badge></td>
                  <td><Badge variant={item.status === 'resolved' ? 'success' : item.status === 'pending' ? 'warning' : 'danger'}>{item.status}</Badge></td>
                  <td>
                    <div className="ar-muted">{JSON.stringify(item.payload)}</div>
                    {item.response !== undefined && <div>→ {JSON.stringify(item.response)}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}

export default {
  group: '기능별 보기',
  order: 6,
  title: '5) 확장 인터랙션 (Mark · Evidence · Custom)',
  badge: 'agent-ui',
  exportPath: 'agent-runtime',
  description: 'agent-ui(AgentThread · TaskPanel) 위에서 Mark(문서 위치 짚기), Evidence(비차단 근거 발행), 동적 등록 커스텀 인터랙션이 동작하는 과정을 확인합니다.',
  spec: [
    { name: 'defineInteraction', type: '(ext) => InteractionExtension', description: 'Zod payload/response 스키마와 blocking 여부로 신규 인터랙션을 정의한다' },
    { name: 'createInteractionBridge', type: '(registry) => InteractionBridge', description: '비차단 발행과 응답 대기(취소 전파 포함)를 통합 관리한다' },
  ],
  render: (log) => <InteractionsExtDemo log={log} />,
} satisfies BookPage;
