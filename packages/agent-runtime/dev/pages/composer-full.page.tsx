import {
  createConversation,
  type AgentPort,
  type AgentUiEvent,
  type BackgroundJobItem,
  type CompletionConfirmState,
  type ComposerContextChip,
  type ComposerEngineProvider,
  type ComposerPermissionMode,
  type ComposerSessionItem,
  type ComposerSettingsState,
  type RichToolMeta,
  type SessionToastItem,
  type SkillStripItem,
  type TurnMeta,
} from 'agent-ui';
import {
  AgentUiProvider,
  CompletionConfirm,
  ComposerSettingsBar,
  DirectivePromptDialog,
  FullComposerPanel,
  InlineSelectionBar,
  RichToolCard,
  SessionDashboard,
  SessionToasts,
  SkillStrip,
  TurnMetaLine,
  type AgentCommand,
  type MentionTarget,
  type Suggestion,
} from 'agent-ui/react';
import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import { FileText, ListTree, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createSessionRegistry, formatAnchorLabel } from '../../src/index';
import {
  cancelAcp,
  resetAcp,
  respondAcpPermission,
  streamAcpPrompt,
  type AcpPermissionView,
} from '../acpClient';
import { QUICK_ACTIONS } from '../prompts';

const PROVIDERS: readonly ComposerEngineProvider[] = [
  {
    id: 'acp',
    label: 'ACP (실제 agy acp 라이브)',
    models: [
      { id: 'gemini-4-neon', name: 'Gemini 4 Neon (agy)' },
      { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon (agy)' },
      { id: 'gemini-helium', name: 'Gemini Helium (agy)' },
      { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen (agy)' },
      { id: 'claude-opus-5-5', name: 'Claude Opus 5.5 (agy)' },
      { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5 (agy)' },
    ],
  },
  {
    id: 'byok',
    label: '시뮬레이션 (BYOK)',
    models: [
      { id: 'gemini-4-neon', name: 'Gemini 4 Neon' },
      { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon (High)' },
      { id: 'gemini-helium', name: 'Gemini Helium' },
      { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen (Fast)' },
      { id: 'gemma-4-31b-it', name: 'Gemma 4 31B' },
    ],
  },
  {
    id: 'managed',
    label: '시뮬레이션 (Managed)',
    models: [
      { id: 'managed/gemini-4-neon', name: 'Managed Gemini 4 Neon' },
      { id: 'managed/gemini-4-hydrogen', name: 'Managed Gemini 4 Hydrogen' },
    ],
  },
];

const INITIAL_SETTINGS: ComposerSettingsState = {
  tabContextMode: 'active-group',
  tabGroups: [
    {
      id: 'grp-spec',
      title: '스펙 문서',
      color: '#7c3aed',
      active: true,
      tabs: [
        { tabId: 't1', path: 'docs/runtime-spec.md', title: 'runtime-spec.md', active: true },
        { tabId: 't2', path: 'docs/roadmap.outline', title: 'roadmap.outline' },
      ],
    },
  ],
  ungroupedTabs: [{ tabId: 't3', path: 'README.md', title: 'README.md' }],
  selectedTabPaths: ['docs/runtime-spec.md', 'docs/roadmap.outline'],
  scopeKind: 'markdown',
  scopeMode: 'section',
  pinnedScopeLabel: null,
  activeDocumentLabel: 'docs/runtime-spec.md',
  sourcesOn: true,
  workspaceFolders: [
    { path: 'docs', name: 'docs', fileCount: 6 },
    { path: 'resources/specs', name: 'resources/specs', fileCount: 14 },
    { path: 'notes', name: 'notes', fileCount: 9 },
  ],
  selectedResourceFolders: ['resources/specs'],
  externalFolders: ['C:/Docs/Shared-Standards'],
};

const MENTIONS: readonly MentionTarget[] = [
  { id: 'docs/runtime-spec.md', label: 'runtime-spec.md', description: 'Markdown 문서' },
  { id: 'docs/roadmap.outline', label: 'roadmap.outline', description: 'Outline 트리' },
  { id: 'resources/specs/quota.md', label: 'quota.md', description: '리소스 문서' },
];

const SUGGESTIONS: readonly Suggestion[] = [
  {
    title: 'Markdown 섹션 근거 보강 (Staged 제안)',
    description: 'resource.search(서버) → markdown.propose_patch(stage) 실행 및 턴 메타 확인',
    prompt: '현재 선택한 Markdown 섹션에 리소스 근거를 확인해서 패치를 제안해 줘',
  },
  {
    title: 'Outline 서브트리 정리',
    description: 'outline.get_tree → outline.propose_patch(baseHash 확인)',
    prompt: 'roadmap.outline의 핵심 마일스톤 불릿을 중복 없이 정리해 줘',
  },
];

const SAMPLE_MD_SECTIONS = [
  { id: 'sec-1', title: '## 1. 세션 및 권한 모드', text: '권한 모드는 auto-stage, ask, plan 세 가지로 나뉘며, plan 모드에서는 수정 도구가 차단됩니다.' },
  { id: 'sec-2', title: '## 2. 폴백 라우팅 및 쿼터', text: '주 공급자가 QUOTA_EXHAUSTED 오류를 반환하면 보조 공급자로 1회 자동 전환하고 차단 시각을 기록합니다.' },
];

const SAMPLE_OUTLINE_NODES = [
  { id: 'n-1', text: 'Phase 1 · 하네스 팩 로더 & 품질 게이트 (Markdown · Outline)' },
  { id: 'n-2', text: 'Phase 2 · ReAct 루프 + RunTrace 재현 로그 + 원장(Ledger)' },
  { id: 'n-3', text: 'Phase 3 · Full AI Composer 멀티 세션 · 설정바 · 인라인 AI 바' },
];

function FullComposerPlayground({ log }: { log: (message: string) => void }) {
  const registry = useMemo(
    () =>
      createSessionRegistry({
        mainKey: 'workspace:main',
        mainTitle: '메인',
        defaultPermissionMode: 'auto-stage',
        defaultEngine: { provider: 'acp', model: 'gemini-4-neon' },
      }),
    [],
  );

  const [rev, setRev] = useState(0);
  const [editorMode, setEditorMode] = useState<'markdown' | 'outline'>('markdown');
  const [selectedMdId, setSelectedMdId] = useState<string>('sec-2');
  const [selectedOutlineIds, setSelectedOutlineIds] = useState<string[]>(['n-2', 'n-3']);
  const [settings, setSettings] = useState<ComposerSettingsState>(INITIAL_SETTINGS);
  const [skillEnabled, setSkillEnabled] = useState(true);
  const [skills, setSkills] = useState<SkillStripItem[]>([
    { id: 'kdeck-arch', title: '아키텍처 스펙 덱', status: 'ready' },
    { id: 'kdeck-policy', title: '보안·권한 정책 덱', status: 'indexing', progress: 68 },
  ]);
  const [attachedContexts, setAttachedContexts] = useState<ComposerContextChip[]>([
    { id: 'ctx-1', kind: 'markdown', label: 'runtime-spec.md', hint: '현재 활성 문서', role: 'target', handle: '#1', pinnable: true, pinned: false },
    { id: 'ctx-2', kind: 'resource', label: 'resources/specs', hint: '마운트된 리소스 폴더', role: 'reference', handle: '#2' },
  ]);
  const [suggestedContexts, setSuggestedContexts] = useState<ComposerContextChip[]>([
    { id: 'sug-1', kind: 'outline', label: 'roadmap.outline (불릿 2개)', hint: '클릭하여 첨부', role: 'target', pinnable: true },
  ]);
  const [toasts, setToasts] = useState<SessionToastItem[]>([]);
  const [confirmReq, setConfirmReq] = useState<CompletionConfirmState | null>(null);
  const [directiveOpen, setDirectiveOpen] = useState(false);
  const [bgJobs, setBgJobs] = useState<BackgroundJobItem[]>([
    {
      id: 'job-kdeck-1',
      title: '보안·권한 정책 덱 (.kdeck)',
      subtitle: 'resources/specs/security-policy.md',
      status: 'running',
      progress: 68,
      badge: '심층 색인',
      detail: '청크 14/20 분석 중 · 경과 8s',
    },
    {
      id: 'job-kdeck-2',
      title: '아키텍처 스펙 덱 (.kdeck)',
      subtitle: 'docs/runtime-spec.md',
      status: 'done',
      badge: '구조',
      detail: '색인 완료 · 카드 24건',
    },
  ]);

  const toolMetaRef = useRef<Map<string, RichToolMeta>>(new Map());
  const turnMetaRef = useRef<Map<string, TurnMeta>>(new Map());
  const approvalResolversRef = useRef<Map<string, (ok: boolean) => void>>(new Map());
  const acpPermByCallRef = useRef<Map<string, AcpPermissionView>>(new Map());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => registry.subscribe(() => setRev((r) => r + 1)), [registry]);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.code === 'BracketLeft' || e.key === '[')) {
        e.preventDefault();
        registry.back();
        log('단축키 Alt+[ → 직전 세션 탭 복귀');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [registry, log]);
  void rev;

  const pushToast = (sessionKey: string, title: string, message: string, tone: SessionToastItem['tone']) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ id, sessionKey, title, message, tone }, ...prev].slice(0, 4));
  };

  // 세션 키별 Conversation 인스턴스 관리
  const conversationsRef = useRef<Map<string, ReturnType<typeof createConversation>>>(new Map());
  const getConversation = (sessionKey: string) => {
    const cached = conversationsRef.current.get(sessionKey);
    if (cached) return cached;

    const port: AgentPort = {
      run(prompt, ctx) {
        let cancelled = false;
        const view = registry.get(sessionKey);
        const mode = view?.permissionMode ?? 'auto-stage';
        const engineProvider = view?.engine?.provider ?? 'acp';
        const engineModel = view?.engine?.model ?? 'gemini-4-neon';

        // ACP 공급자 선택 시 실제 로컬 `agy acp --stdio` 브릿지로 스트리밍
        if (engineProvider === 'acp') {
          const abort = new AbortController();
          const acpMode = mode === 'plan' ? 'plan' : mode === 'ask' ? 'default' : 'accept-edits';
          const queue: AgentUiEvent[] = [];
          let wake: (() => void) | null = null;
          let closed = false;
          const push = (ev: AgentUiEvent) => {
            queue.push(ev);
            const w = wake;
            wake = null;
            w?.();
          };
          const finish = () => {
            closed = true;
            const w = wake;
            wake = null;
            w?.();
          };

          void (async () => {
            const startedAt = Date.now();
            let firstTokenAt: number | undefined;
            registry.setStatus(sessionKey, 'running');
            try {
              await streamAcpPrompt(
                { sessionKey: `composer:${sessionKey}`, prompt, model: engineModel, mode: acpMode },
                (ev) => {
                  switch (ev.type) {
                    case 'thought':
                      push({ type: 'reasoning', delta: ev.delta });
                      break;
                    case 'text':
                      if (firstTokenAt === undefined) firstTokenAt = Date.now() - startedAt;
                      push({ type: 'text', delta: ev.delta });
                      break;
                    case 'tool_call':
                      toolMetaRef.current.set(ev.callId, { risk: 'read', server: true, summary: 'agy acp 도구 실행' });
                      push({ type: 'tool_call', callId: ev.callId, name: ev.name, input: ev.input });
                      break;
                    case 'tool_result':
                      push({ type: 'tool_result', callId: ev.callId, name: ev.name, result: ev.result });
                      break;
                    case 'permission_request':
                      acpPermByCallRef.current.set(ev.request.toolCallId, ev.request);
                      toolMetaRef.current.set(ev.request.toolCallId, {
                        risk: 'write',
                        server: true,
                        summary: 'agy acp 권한 승인 필요',
                        awaitingApproval: true,
                      });
                      registry.setStatus(sessionKey, 'awaiting_approval');
                      pushToast(sessionKey, view?.title ?? '세션', `${ev.request.title} 권한 승인이 필요합니다`, 'attention');
                      setRev((r) => r + 1);
                      break;
                    case 'usage':
                      turnMetaRef.current.set(ctx.replyId, {
                        model: ev.model,
                        firstTokenMs: firstTokenAt,
                        durationMs: Date.now() - startedAt,
                        inputTokens: ev.input,
                        outputTokens: ev.output,
                        cachedTokens: ev.cached,
                      });
                      break;
                    case 'done':
                      if (!turnMetaRef.current.has(ctx.replyId)) {
                        turnMetaRef.current.set(ctx.replyId, {
                          model: engineModel,
                          firstTokenMs: firstTokenAt,
                          durationMs: Date.now() - startedAt,
                        });
                      }
                      registry.setStatus(sessionKey, 'idle');
                      if (!registry.isForeground(sessionKey)) {
                        pushToast(sessionKey, registry.get(sessionKey)?.title ?? '백그라운드 세션', 'agy acp 응답 완료', 'done');
                      }
                      push({ type: 'done' });
                      break;
                    case 'error':
                      registry.setStatus(sessionKey, 'error');
                      push({ type: 'error', code: ev.code, message: ev.message });
                      break;
                  }
                },
                abort.signal,
              );
            } catch (err) {
              if (abort.signal.aborted) {
                registry.setStatus(sessionKey, 'interrupted');
                push({ type: 'error', code: 'cancelled', message: '중단되었습니다.' });
              } else {
                registry.setStatus(sessionKey, 'error');
                push({ type: 'error', code: 'acp_error', message: err instanceof Error ? err.message : String(err) });
              }
            } finally {
              finish();
            }
          })();

          return {
            events: (async function* () {
              while (!closed || queue.length > 0) {
                if (queue.length > 0) {
                  yield queue.shift()!;
                  continue;
                }
                await new Promise<void>((r) => {
                  wake = r;
                });
              }
            })(),
            cancel() {
              void cancelAcp(`composer:${sessionKey}`);
              abort.abort();
            },
          };
        }

        const events: AsyncIterable<AgentUiEvent> = (async function* () {
          const startedAt = Date.now();
          registry.setStatus(sessionKey, 'running');
          yield {
            type: 'reasoning',
            delta: `[권한=${mode} · 범위=${settingsRef.current.scopeMode}] "${prompt}" 요청을 분석하고 필요한 도구를 선택합니다.`,
          };
          await new Promise((r) => setTimeout(r, 180));
          if (cancelled) return;

          // 1. 서버 리소스 검색 도구
          const searchCallId = `call-search-${Date.now()}`;
          toolMetaRef.current.set(searchCallId, {
            risk: 'read',
            summary: '리소스 폴더에서 근거 검색',
            server: true,
            async: true,
            targets: [{ kind: 'resource', id: 'resources/specs/quota.md', label: 'quota.md' }],
          });
          yield { type: 'tool_call', callId: searchCallId, name: 'resource.search', input: { query: prompt.slice(0, 32), folders: settingsRef.current.selectedResourceFolders } };
          await new Promise((r) => setTimeout(r, 220));
          if (cancelled) return;
          yield {
            type: 'tool_result',
            callId: searchCallId,
            name: 'resource.search',
            result: { ok: true, output: { hits: 2, topSource: 'res:resources/specs/quota.md#L12-L24' } },
          };

          // 2. plan 모드이면 수정 도구를 차단하고 분석만 반환
          if (mode === 'plan') {
            yield {
              type: 'text',
              delta: `### 계획 전용(plan) 분석 결과\n- **요청**: ${prompt}\n- **확인된 근거**: \`res:resources/specs/quota.md#L12-L24\`\n- 현재 권한 모드가 \`plan\`이므로 문서 수정 도구는 호출하지 않았습니다.`,
            };
            turnMetaRef.current.set(ctx.replyId, {
              model: engineModel,
              firstTokenMs: 210,
              durationMs: Date.now() - startedAt,
              inputTokens: 520,
              outputTokens: 160,
              cachedTokens: 280,
            });
            registry.setStatus(sessionKey, 'idle');
            yield { type: 'done' };
            return;
          }

          // 3. Markdown 또는 Outline 패치 제안 도구
          const isOutline = sessionKey.includes('outline') || settingsRef.current.scopeKind === 'outline';
          const patchCallId = `call-patch-${Date.now()}`;
          const toolName = isOutline ? 'outline.propose_patch' : 'markdown.propose_patch';
          const needsApproval = mode === 'ask';

          toolMetaRef.current.set(patchCallId, {
            risk: 'stage',
            summary: isOutline ? '아웃라인 서브트리 패치 제출' : 'Markdown 섹션 패치 제출',
            awaitingApproval: needsApproval,
            targets: isOutline
              ? [{ kind: 'outline', id: 'n-2', label: 'roadmap.outline#n-2' }]
              : [{ kind: 'markdown', id: 'sec-2', label: 'runtime-spec.md#sec-2' }],
          });
          yield {
            type: 'tool_call',
            callId: patchCallId,
            name: toolName,
            input: isOutline
              ? { path: 'docs/roadmap.outline', baseHash: 'h8f3c9', targetNodeIds: ['n-2', 'n-3'] }
              : { path: 'docs/runtime-spec.md', targetId: 'sec-2', reason: '근거 보강 및 문장 정리' },
          };

          if (needsApproval) {
            registry.setStatus(sessionKey, 'awaiting_approval');
            pushToast(sessionKey, view?.title ?? '세션', `${toolName} 실행 승인이 필요합니다`, 'attention');
            const allowed = await new Promise<boolean>((resolve) => {
              approvalResolversRef.current.set(patchCallId, resolve);
            });
            approvalResolversRef.current.delete(patchCallId);
            if (!allowed) {
              toolMetaRef.current.set(patchCallId, {
                ...(toolMetaRef.current.get(patchCallId) ?? { risk: 'stage' }),
                awaitingApproval: false,
                denied: true,
              });
              yield {
                type: 'tool_result',
                callId: patchCallId,
                name: toolName,
                result: { ok: false, error: '사용자가 도구 실행을 거부했습니다.' },
              };
              yield { type: 'text', delta: '도구 실행이 거부되어 변경안을 제출하지 않았습니다.' };
              registry.setStatus(sessionKey, 'idle');
              yield { type: 'done' };
              return;
            }
            toolMetaRef.current.set(patchCallId, {
              ...(toolMetaRef.current.get(patchCallId) ?? { risk: 'stage' }),
              awaitingApproval: false,
            });
            registry.setStatus(sessionKey, 'running');
          } else {
            await new Promise((r) => setTimeout(r, 220));
          }

          if (cancelled) return;
          yield {
            type: 'tool_result',
            callId: patchCallId,
            name: toolName,
            result: { ok: true, output: { stagedDiffId: `diff-${Date.now().toString(36)}`, status: 'staged' } },
          };

          const curReviews = (registry.get(sessionKey)?.reviewCount ?? 0) + 1;
          registry.setReviewCount(sessionKey, curReviews);
          yield {
            type: 'text',
            delta: `### 변경안 제출 완료 (${toolName})\n- **대상**: ${isOutline ? '`docs/roadmap.outline` (n-2, n-3)' : '`docs/runtime-spec.md` (## 2. 폴백 라우팅 및 쿼터)'}\n- **근거**: \`res:resources/specs/quota.md#L12-L24\`\n- Staged 변경안 **${curReviews}건**이 검토 대기 중입니다.`,
          };

          turnMetaRef.current.set(ctx.replyId, {
            model: engineModel,
            firstTokenMs: 240,
            durationMs: Date.now() - startedAt,
            inputTokens: 780,
            outputTokens: 295,
            cachedTokens: 410,
          });
          registry.setStatus(sessionKey, 'needs_review');
          if (!registry.isForeground(sessionKey)) {
            pushToast(sessionKey, registry.get(sessionKey)?.title ?? '백그라운드 세션', `변경안 ${curReviews}건 검토 준비 완료`, 'done');
          }
          yield { type: 'done' };
        })();

        return {
          events,
          cancel() {
            cancelled = true;
            registry.setStatus(sessionKey, 'interrupted');
          },
        };
      },
    };

    const conv = createConversation(port);
    conversationsRef.current.set(sessionKey, conv);
    return conv;
  };

  const tabState = registry.tabState();
  const fgKey = tabState.foreground;
  const fgSession = registry.get(fgKey) ?? registry.list()[0]!;
  const fgConversation = getConversation(fgKey);

  const sessionsForUi: ComposerSessionItem[] = registry.list().map((s) => ({
    key: s.key,
    kind: s.kind,
    title: s.title,
    instruction: s.instruction,
    anchorLabel: s.anchor?.label,
    anchorSurface: s.anchor?.surface,
    status: s.status,
    lifecycle: s.lifecycle,
    unread: s.unread,
    reviewCount: s.reviewCount,
    queuedCount: s.queuedCount,
    createdAt: s.createdAt,
    completedAt: s.completedAt,
  }));

  const launchAnchoredDirect = (surface: 'markdown' | 'outline' | 'files', path: string, itemIds: readonly string[], prompt: string) => {
    const unit = surface === 'outline' ? '불릿' : surface === 'markdown' ? '섹션' : '파일';
    const created = registry.createAnchored(
      { surface, path, itemIds, label: formatAnchorLabel(path, itemIds.length, unit) },
      { instruction: prompt },
    );
    const conv = getConversation(created.key);
    void conv.send(prompt);
    log(`AI Direct 백그라운드 세션 시작: [${created.anchor?.label}] "${prompt}"`);
  };

  const requestComplete = (key: string) => {
    const s = registry.get(key);
    if (!s || s.kind === 'main') return;
    if (s.reviewCount > 0) {
      setConfirmReq({ sessionKey: key, title: s.title, reviewCount: s.reviewCount });
      return;
    }
    registry.complete(key);
    log(`세션 완료: ${s.title}`);
  };

  const slashCommands: readonly AgentCommand[] = [
    {
      id: 'kdeck',
      label: '/지식덱',
      description: '지식 덱 스킬 켜기/끄기',
      run: () => {
        setSkillEnabled((v) => !v);
        log('슬래시 명령 /지식덱 토글');
      },
    },
    {
      id: 'plan',
      label: '/plan',
      description: '권한 모드를 계획 전용(plan)으로 전환',
      run: () => {
        registry.setPermissionMode(fgKey, 'plan');
        log('권한 모드 → plan');
      },
    },
    {
      id: 'ask',
      label: '/ask',
      description: '권한 모드를 매번 확인(ask)으로 전환',
      run: () => {
        registry.setPermissionMode(fgKey, 'ask');
        log('권한 모드 → ask');
      },
    },
  ];

  const activeEngine = fgSession.engine ?? { provider: 'byok', model: 'gemini-4-neon' };

  return (
    <div className="ar-stack">
      <div className="ar-head">
        <div className="db-row">
          <Button
            size="xs"
            variant={editorMode === 'markdown' ? 'primary' : 'outline'}
            onClick={() => {
              setEditorMode('markdown');
              setSettings((s) => ({ ...s, scopeKind: 'markdown', activeDocumentLabel: 'docs/runtime-spec.md' }));
            }}
          >
            <FileText size={13} /> Markdown (.md)
          </Button>
          <Button
            size="xs"
            variant={editorMode === 'outline' ? 'primary' : 'outline'}
            onClick={() => {
              setEditorMode('outline');
              setSettings((s) => ({ ...s, scopeKind: 'outline', activeDocumentLabel: 'docs/roadmap.outline' }));
            }}
          >
            <ListTree size={13} /> Outline (.outline)
          </Button>
          <Button size="xs" variant="outline" onClick={() => setDirectiveOpen(true)}>
            <Sparkles size={13} /> 탐색기 AI Direct 다이얼로그
          </Button>
        </div>
        <div className="db-row">
          <Badge variant="accent">세션 {registry.list().length}개</Badge>
          <Badge variant={registry.attentionCount() > 0 ? 'warning' : 'neutral'}>확인 필요 {registry.attentionCount()}</Badge>
        </div>
      </div>

      <SessionToasts
        toasts={toasts}
        onOpen={(key) => {
          registry.setForeground(key);
          setToasts((prev) => prev.filter((t) => t.sessionKey !== key));
        }}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      <div className="ar-composer-workbench">
        {/* 좌측: 멀티 세션 + 백그라운드 작업 대시보드 */}
        <div className="ar-workbench-pane">
          <SessionDashboard
            sessions={sessionsForUi}
            foregroundKey={fgKey}
            backgroundJobs={bgJobs.map((job) => ({
              ...job,
              onStop:
                job.status === 'running'
                  ? () => {
                      setBgJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, status: 'cancelled', detail: '사용자가 중지함' } : j)));
                      log(`백그라운드 작업 중지: ${job.title}`);
                    }
                  : undefined,
            }))}
            onOpen={(key) => registry.setForeground(key)}
            onReveal={(key) => log(`기준점으로 이동: ${registry.get(key)?.anchor?.label ?? key}`)}
            onStop={(key) => {
              getConversation(key).cancel();
              log(`세션 중지: ${key}`);
            }}
            onComplete={requestComplete}
            onReopen={(key) => registry.reopen(key)}
          />
        </div>

        {/* 중앙: 순수 Markdown / Outline 에디터 + 3단계 인라인 AI 바 */}
        <div className="ar-workbench-pane ar-editor-mock">
          <div className="ar-head">
            <strong>{editorMode === 'markdown' ? 'docs/runtime-spec.md' : 'docs/roadmap.outline'}</strong>
            <InlineSelectionBar
              quickActions={QUICK_ACTIONS}
              count={editorMode === 'markdown' ? 1 : selectedOutlineIds.length}
              countLabel={editorMode === 'markdown' ? '섹션 1개' : `불릿 ${selectedOutlineIds.length}개`}
              plainText={
                editorMode === 'markdown'
                  ? (SAMPLE_MD_SECTIONS.find((s) => s.id === selectedMdId)?.text ?? '')
                  : SAMPLE_OUTLINE_NODES.filter((n) => selectedOutlineIds.includes(n.id)).map((n) => n.text).join('\n')
              }
              onAiDirect={(prompt) => {
                if (editorMode === 'markdown') {
                  launchAnchoredDirect('markdown', 'docs/runtime-spec.md', [selectedMdId], prompt);
                } else {
                  launchAnchoredDirect('outline', 'docs/roadmap.outline', selectedOutlineIds, prompt);
                }
              }}
              onAttachToComposer={() => {
                const label = editorMode === 'markdown' ? `runtime-spec.md#${selectedMdId}` : `roadmap.outline (${selectedOutlineIds.length}불릿)`;
                setAttachedContexts((prev) =>
                  prev.some((c) => c.label === label)
                    ? prev
                    : [...prev, { id: `sel-${Date.now()}`, kind: editorMode, label, role: 'target', pinnable: true }],
                );
                log(`선택 영역 Composer 첨부: ${label}`);
              }}
            />
          </div>

          {editorMode === 'markdown' ? (
            <div className="ar-stack">
              {SAMPLE_MD_SECTIONS.map((sec) => (
                <Card
                  key={sec.id}
                  variant={selectedMdId === sec.id ? 'panel' : 'outlined'}
                  onClick={() => setSelectedMdId(sec.id)}
                  style={{ cursor: 'pointer', borderColor: selectedMdId === sec.id ? 'var(--dd-accent)' : undefined }}
                >
                  <Card.Content>
                    <strong>{sec.title}</strong>
                    <p className="ar-muted" style={{ marginTop: 4 }}>{sec.text}</p>
                  </Card.Content>
                </Card>
              ))}
            </div>
          ) : (
            <div className="ar-stack">
              {SAMPLE_OUTLINE_NODES.map((node) => {
                const selected = selectedOutlineIds.includes(node.id);
                return (
                  <button
                    key={node.id}
                    type="button"
                    className="ar-lane"
                    data-state={selected ? 'active' : undefined}
                    style={{ textAlign: 'left', cursor: 'pointer' }}
                    onClick={() =>
                      setSelectedOutlineIds((prev) =>
                        prev.includes(node.id) ? (prev.length > 1 ? prev.filter((id) => id !== node.id) : prev) : [...prev, node.id],
                      )
                    }
                  >
                    <span>• {node.text}</span>
                  </button>
                );
              })}
            </div>
          )}
          <p className="ar-muted">
            우상단 <code>⋯</code> 인라인 바에서 <b>AI Direct</b>를 누르면 현재 포커스를 유지한 채 백그라운드 기준점 세션이 생성됩니다. 단축키 <code>Alt+[</code>로 직전 세션 탭으로 복귀할 수 있습니다.
          </p>
        </div>

        {/* 우측: Full AI Composer */}
        <div className="ar-workbench-pane">
          <AgentUiProvider
            key={fgKey}
            conversation={fgConversation}
            language="ko"
            suggestions={SUGGESTIONS}
            renderTool={(tool) => (
              <RichToolCard
                tool={tool}
                meta={toolMetaRef.current.get(tool.callId)}
                onApprove={(callId) => {
                  const acpPerm = acpPermByCallRef.current.get(callId);
                  if (acpPerm) {
                    const allowOpt = acpPerm.options.find((o) => o.kind === 'allow_once' || o.kind === 'allow_always') ?? acpPerm.options[0];
                    void respondAcpPermission(acpPerm.requestId, allowOpt?.optionId ?? null);
                    acpPermByCallRef.current.delete(callId);
                    toolMetaRef.current.set(callId, { ...(toolMetaRef.current.get(callId) ?? { risk: 'write' }), awaitingApproval: false });
                    registry.setStatus(fgKey, 'running');
                  } else {
                    approvalResolversRef.current.get(callId)?.(true);
                  }
                  setRev((r) => r + 1);
                  log(`도구 허용: ${tool.name}`);
                }}
                onDeny={(callId) => {
                  const acpPerm = acpPermByCallRef.current.get(callId);
                  if (acpPerm) {
                    const denyOpt = acpPerm.options.find((o) => o.kind.startsWith('reject'));
                    void respondAcpPermission(acpPerm.requestId, denyOpt?.optionId ?? null);
                    acpPermByCallRef.current.delete(callId);
                    toolMetaRef.current.set(callId, { ...(toolMetaRef.current.get(callId) ?? { risk: 'write' }), awaitingApproval: false, denied: true });
                    registry.setStatus(fgKey, 'running');
                  } else {
                    approvalResolversRef.current.get(callId)?.(false);
                  }
                  setRev((r) => r + 1);
                  log(`도구 거부: ${tool.name}`);
                }}
                onClickTarget={(target) => log(`엔티티 칩 클릭 → ${target.kind}:${target.id}`)}
              />
            )}
            renderReplyFooter={(msg) => {
              const meta = turnMetaRef.current.get(msg.id);
              return meta ? <TurnMetaLine meta={meta} /> : null;
            }}
          >
            <FullComposerPanel
              placeholder="질문하거나 /지식덱, /ask, /plan, @문서를 입력해 보세요"
              commands={slashCommands}
              mentions={MENTIONS}
              onMention={(target) => {
                setAttachedContexts((prev) =>
                  prev.some((c) => c.id === target.id)
                    ? prev
                    : [...prev, { id: target.id, kind: target.id.endsWith('.outline') ? 'outline' : 'markdown', label: target.label, role: 'reference', pinnable: true }],
                );
              }}
              onDropFiles={(files) => {
                const added: ComposerContextChip[] = files.map((f, i) => ({
                  id: `file-${Date.now()}-${i}`,
                  kind: 'file',
                  label: f.name,
                  role: 'reference',
                }));
                setAttachedContexts((prev) => [...prev, ...added]);
                log(`파일 첨부: ${files.map((f) => f.name).join(', ')}`);
              }}
              sessionTabs={{
                mainKey: registry.mainKey,
                openTabKeys: tabState.tabs,
                foregroundKey: fgKey,
                canGoBack: tabState.canGoBack,
                sessions: sessionsForUi,
                onSelect: (key) => registry.setForeground(key),
                onBack: () => registry.back(),
                onCloseTab: (key) => registry.closeTab(key),
                onRevealAnchor: (key) => log(`기준점 보기: ${registry.get(key)?.anchor?.label ?? key}`),
                onComplete: requestComplete,
              }}
              header={{
                title: 'AI 도우미',
                sessionId: fgKey,
                permissionMode: fgSession.permissionMode,
                onChangePermissionMode: (mode: ComposerPermissionMode) => {
                  registry.setPermissionMode(fgKey, mode);
                  log(`권한 모드 변경: ${mode}`);
                },
                engine: {
                  provider: activeEngine.provider,
                  model: activeEngine.model,
                  providers: PROVIDERS,
                  warmPool: activeEngine.provider === 'acp' ? { ready: 2, warming: 0 } : undefined,
                },
                onChangeEngine: (provider, model) => {
                  registry.setEngine(fgKey, { provider, model });
                  log(`엔진 변경: ${provider} / ${model}`);
                },
                onNewSession: () => {
                  conversationsRef.current.delete(fgKey);
                  registry.setReviewCount(fgKey, 0);
                  if (activeEngine.provider === 'acp') {
                    void resetAcp(`composer:${fgKey}`).catch(() => undefined);
                  }
                  setRev((r) => r + 1);
                  log('새 대화 시작');
                },
              }}
              attachedContexts={attachedContexts}
              suggestedContexts={suggestedContexts}
              onRemoveContext={(id) => setAttachedContexts((prev) => prev.filter((c) => c.id !== id))}
              onToggleContextRole={(id, nextRole) =>
                setAttachedContexts((prev) => prev.map((c) => (c.id === id ? { ...c, role: nextRole } : c)))
              }
              onToggleContextPin={(id) => {
                setAttachedContexts((prev) =>
                  prev.map((c) => {
                    if (c.id !== id) return c;
                    const nextPinned = !c.pinned;
                    setSettings((s) => ({ ...s, pinnedScopeLabel: nextPinned ? c.label : null }));
                    return { ...c, pinned: nextPinned };
                  }),
                );
              }}
              onAcceptSuggestedContext={(chip) => {
                setSuggestedContexts((prev) => prev.filter((c) => c.id !== chip.id));
                setAttachedContexts((prev) => [...prev, chip]);
              }}
              skillStrip={
                <SkillStrip
                  enabled={skillEnabled}
                  items={skills}
                  onToggleEnabled={setSkillEnabled}
                  onToggleExclude={(id, excluded) => setSkills((prev) => prev.map((s) => (s.id === id ? { ...s, excluded } : s)))}
                  onRestoreAll={() => setSkills((prev) => prev.map((s) => ({ ...s, excluded: false })))}
                />
              }
              settingsBar={
                <ComposerSettingsBar
                  state={settings}
                  onChangeTabMode={(mode) => setSettings((s) => ({ ...s, tabContextMode: mode }))}
                  onToggleTabPaths={(paths, on) =>
                    setSettings((s) => {
                      const next = new Set(s.selectedTabPaths);
                      for (const p of paths) {
                        if (on) next.add(p);
                        else next.delete(p);
                      }
                      return { ...s, tabContextMode: 'manual', selectedTabPaths: [...next] };
                    })
                  }
                  onChangeScopeMode={(mode) => setSettings((s) => ({ ...s, scopeMode: mode }))}
                  onClearScopePin={() => {
                    setSettings((s) => ({ ...s, pinnedScopeLabel: null }));
                    setAttachedContexts((prev) => prev.map((c) => ({ ...c, pinned: false })));
                  }}
                  onToggleSources={(on) => setSettings((s) => ({ ...s, sourcesOn: on }))}
                  onToggleResourceFolder={(folder) =>
                    setSettings((s) => ({
                      ...s,
                      selectedResourceFolders: s.selectedResourceFolders.includes(folder)
                        ? s.selectedResourceFolders.filter((f) => f !== folder)
                        : [...s.selectedResourceFolders, folder],
                    }))
                  }
                  onAddExternalFolder={(absPath) =>
                    setSettings((s) => ({
                      ...s,
                      externalFolders: s.externalFolders.includes(absPath) ? s.externalFolders : [...s.externalFolders, absPath],
                    }))
                  }
                  onRemoveExternalFolder={(absPath) =>
                    setSettings((s) => ({ ...s, externalFolders: s.externalFolders.filter((f) => f !== absPath) }))
                  }
                />
              }
              stagedBar={
                fgSession.reviewCount > 0 ? (
                  <div className="ar-staged-strip">
                    <span>검토 대기 변경안 {fgSession.reviewCount}건</span>
                    <div className="db-row">
                      <Button
                        size="xs"
                        variant="primary"
                        onClick={() => {
                          registry.setReviewCount(fgKey, 0);
                          log(`변경안 모두 승인 (${fgKey})`);
                        }}
                      >
                        모두 승인
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          registry.setReviewCount(fgKey, 0);
                          log(`변경안 거절 (${fgKey})`);
                        }}
                      >
                        거절
                      </Button>
                    </div>
                  </div>
                ) : undefined
              }
            />
          </AgentUiProvider>
        </div>
      </div>

      <CompletionConfirm
        request={confirmReq}
        onCancel={() => setConfirmReq(null)}
        onKeepAndComplete={() => {
          if (confirmReq) {
            registry.complete(confirmReq.sessionKey);
            log(`변경안 유지하고 세션 완료: ${confirmReq.title}`);
          }
          setConfirmReq(null);
        }}
        onDiscardAndComplete={() => {
          if (confirmReq) {
            registry.setReviewCount(confirmReq.sessionKey, 0);
            registry.complete(confirmReq.sessionKey);
            log(`변경안 버리고 세션 완료: ${confirmReq.title}`);
          }
          setConfirmReq(null);
        }}
      />

      <DirectivePromptDialog
        open={directiveOpen}
        targetLabel="docs/runtime-spec.md 외 1개"
        onClose={() => setDirectiveOpen(false)}
        onSubmit={(prompt) => launchAnchoredDirect('files', 'docs/runtime-spec.md', ['docs/runtime-spec.md', 'docs/roadmap.outline'], prompt)}
      />
    </div>
  );
}

export default {
  group: '종합 Playground',
  order: 2,
  title: '★ Full AI Composer',
  badge: 'agent-ui full',
  exportPath: 'agent-ui/react',
  description: '멀티 세션 탭(SessionTabs), 상태별 세션 대시보드(SessionDashboard + backgroundJobs), 권한 모드(auto-stage/ask/plan), 3슬롯 설정바, 스킬 스트립, 컨텍스트 역할/핀, 리치 도구 카드, 3단계 인라인 AI 바를 순수 Markdown/Outline 환경으로 통합 검증합니다.',
  spec: [
    { name: 'FullComposerPanel', type: 'agent-ui/react', description: 'SessionTabs + ComposerHeader + SettingsBar + SkillStrip + ContextChipsBar + RichToolCard 통합 컴포저' },
    { name: 'SessionDashboard + InlineSelectionBar', type: 'agent-ui/react', description: '백그라운드 기준점 세션 모니터링 및 선택 영역 3단계 AI Direct 바' },
  ],
  render: (log) => <FullComposerPlayground log={log} />,
} satisfies BookPage;
