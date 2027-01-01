import { IconButton } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Brain, CheckCircle2, ChevronDown, ChevronRight, Loader2, LocateFixed, MessageSquare, RotateCcw, Square } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { BackgroundJobItem, ComposerSessionItem } from '../headless/composerTypes';
import { SESSION_STATUS_LABEL, SessionStatusDot } from './SessionTabs';
import './agentUi.css';

export interface SessionDashboardProps {
  readonly sessions: readonly ComposerSessionItem[];
  readonly foregroundKey: string;
  readonly backgroundJobs?: readonly BackgroundJobItem[];
  readonly onOpen: (key: string) => void;
  readonly onReveal?: (key: string) => void;
  readonly onStop?: (key: string) => void;
  readonly onComplete?: (key: string) => void;
  readonly onReopen?: (key: string) => void;
}

interface SessionGroupDef {
  readonly id: string;
  readonly label: string;
  readonly match: (s: ComposerSessionItem) => boolean;
  readonly collapsedByDefault?: boolean;
}

const GROUPS: readonly SessionGroupDef[] = [
  {
    id: 'attention',
    label: '내 손 필요',
    match: (v) => v.lifecycle !== 'completed' && (v.status === 'awaiting_approval' || v.status === 'needs_review' || v.status === 'error'),
  },
  { id: 'running', label: '진행 중', match: (v) => v.status === 'running' },
  { id: 'queued', label: '대기열', match: (v) => v.status === 'queued' },
  { id: 'lost', label: '기준점 없음', match: (v) => v.lifecycle === 'anchor-lost' && v.status !== 'running' && v.status !== 'queued' },
  { id: 'idle', label: '끝남 · 끊김', match: (v) => v.lifecycle === 'active' && (v.status === 'idle' || v.status === 'interrupted') },
  { id: 'done', label: '완료', match: (v) => v.lifecycle === 'completed', collapsedByDefault: true },
];

function ActionBtn({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <IconButton
      size="xs" label={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {children}
    </IconButton>
  );
}

/**
 * 전체 세션 + 백그라운드 비동기 작업 통합 대시보드 (`ai-composer/SessionDashboard.tsx` 대응).
 */
export function SessionDashboard({
  sessions,
  foregroundKey,
  backgroundJobs = [],
  onOpen,
  onReveal,
  onStop,
  onComplete,
  onReopen,
}: SessionDashboardProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => ({
    ...Object.fromEntries(GROUPS.filter((g) => g.collapsedByDefault).map((g) => [g.id, true])),
    'bg-done': true,
  }));

  const main = sessions.find((s) => s.kind === 'main') ?? null;
  const anchored = useMemo(
    () => sessions.filter((s) => s.kind === 'anchored').sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [sessions],
  );
  const activeBg = useMemo(
    () => backgroundJobs.filter((j) => j.status === 'running' || j.status === 'queued' || j.status === 'error'),
    [backgroundJobs],
  );
  const doneBg = useMemo(
    () => backgroundJobs.filter((j) => j.status === 'done' || j.status === 'cancelled'),
    [backgroundJobs],
  );

  const grouped = useMemo(() => {
    const placed = new Set<string>();
    return GROUPS.map((group) => ({
      group,
      items: anchored.filter((item) => {
        if (placed.has(item.key) || !group.match(item)) return false;
        placed.add(item.key);
        return true;
      }),
    }));
  }, [anchored]);

  const activeCount =
    anchored.filter((v) => v.lifecycle !== 'completed').length +
    (main && main.status !== 'idle' ? 1 : 0) +
    activeBg.filter((j) => j.status === 'running' || j.status === 'queued').length;

  const toggleGroup = (id: string) => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="agent-session-dashboard" data-testid="session-dashboard">
      <div className="agent-dash-header">
        <strong>AI 세션</strong>
        <span className="agent-note">진행 {activeCount}</span>
      </div>

      <div className="agent-dash-body">
        {main && (
          <div
            role="button"
            tabIndex={0}
            className="agent-dash-row"
            data-active={foregroundKey === main.key ? 'true' : undefined}
            onClick={() => onOpen(main.key)}
            onKeyDown={(e) => e.key === 'Enter' && onOpen(main.key)}
          >
            <div className="agent-dash-row-icon">
              {main.status === 'idle' ? <MessageSquare size={12} /> : <SessionStatusDot status={main.status} />}
            </div>
            <div className="agent-dash-row-main">
              <div className="agent-dash-row-title">{main.title}</div>
              <div className="agent-dash-row-sub">기준점 없는 메인 대화</div>
            </div>
            {(main.status === 'running' || main.status === 'awaiting_approval') && onStop && (
              <ActionBtn title="멈추기" onClick={() => onStop(main.key)}>
                <Square size={11} />
              </ActionBtn>
            )}
          </div>
        )}

        {activeBg.length > 0 && (
          <div className="agent-dash-group">
            <Pressable className="agent-dash-group-head" onClick={() => toggleGroup('bg-active')}>
              {collapsed['bg-active'] ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              <span>백그라운드 작업</span>
              <span className="agent-note">{activeBg.length}</span>
            </Pressable>
            {!collapsed['bg-active'] &&
              activeBg.map((job) => <BackgroundJobRow key={job.id} job={job} />)}
          </div>
        )}

        {anchored.length === 0 && backgroundJobs.length === 0 && (
          <p className="agent-dash-empty">
            Markdown 구간 · Outline 불릿 · 파일을 선택하고 <strong>AI Direct</strong>로 지시를 던지면 여기에서 백그라운드 진행 현황을 볼 수 있습니다.
          </p>
        )}

        {grouped.map(({ group, items }) =>
          items.length === 0 ? null : (
            <div key={group.id} className="agent-dash-group" data-testid={`session-group-${group.id}`}>
              <Pressable className="agent-dash-group-head" onClick={() => toggleGroup(group.id)}>
                {collapsed[group.id] ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                <span>{group.label}</span>
                <span className="agent-note">{items.length}</span>
              </Pressable>
              {!collapsed[group.id] &&
                items.map((v) => (
                  <div
                    key={v.key}
                    role="button"
                    tabIndex={0}
                    className="agent-dash-row"
                    data-active={foregroundKey === v.key ? 'true' : undefined}
                    onClick={() => (v.lifecycle === 'completed' ? (onReopen ?? onOpen)(v.key) : onOpen(v.key))}
                    onKeyDown={(e) => e.key === 'Enter' && (v.lifecycle === 'completed' ? (onReopen ?? onOpen)(v.key) : onOpen(v.key))}
                  >
                    <div className="agent-dash-row-icon">
                      <SessionStatusDot status={v.status} />
                    </div>
                    <div className="agent-dash-row-main">
                      <div className="agent-dash-row-title" data-unread={v.unread ? 'true' : undefined}>
                        <span>{v.title}</span>
                        {v.unread && <span className="agent-unread-dot" />}
                      </div>
                      <div className="agent-dash-row-sub">
                        <span>{v.anchorLabel ?? '기준점'}</span>
                        <span> · {SESSION_STATUS_LABEL[v.status]}</span>
                        {v.reviewCount > 0 && <span className="agent-dash-review-pill">변경안 {v.reviewCount}</span>}
                      </div>
                    </div>
                    <div className="agent-dash-row-actions">
                      {v.lifecycle === 'completed' ? (
                        onReopen && (
                          <ActionBtn title="다시 열기" onClick={() => onReopen(v.key)}>
                            <RotateCcw size={11} />
                          </ActionBtn>
                        )
                      ) : (
                        <>
                          {v.anchorLabel && onReveal && (
                            <ActionBtn title="기준점으로 이동" onClick={() => onReveal(v.key)}>
                              <LocateFixed size={11} />
                            </ActionBtn>
                          )}
                          {(v.status === 'running' || v.status === 'queued' || v.status === 'awaiting_approval') && onStop && (
                            <ActionBtn title="멈추기" onClick={() => onStop(v.key)}>
                              <Square size={11} />
                            </ActionBtn>
                          )}
                          {onComplete && (
                            <ActionBtn title="세션 완료" onClick={() => onComplete(v.key)}>
                              <CheckCircle2 size={11} />
                            </ActionBtn>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          ),
        )}

        {doneBg.length > 0 && (
          <div className="agent-dash-group">
            <Pressable className="agent-dash-group-head" onClick={() => toggleGroup('bg-done')}>
              {collapsed['bg-done'] ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              <span>완료된 백그라운드 작업</span>
              <span className="agent-note">{doneBg.length}</span>
            </Pressable>
            {!collapsed['bg-done'] && doneBg.map((job) => <BackgroundJobRow key={job.id} job={job} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function BackgroundJobRow({ job }: { readonly job: BackgroundJobItem }) {
  const running = job.status === 'running' || job.status === 'queued';
  const pct = Math.max(0, Math.min(100, Math.round(job.progress ?? 0)));
  return (
    <div
      className="agent-dash-row"
      role={job.onOpen ? 'button' : undefined}
      tabIndex={job.onOpen ? 0 : undefined}
      onClick={() => job.onOpen?.()}
      onKeyDown={(e) => e.key === 'Enter' && job.onOpen?.()}
    >
      <div className="agent-dash-row-icon">
        {running ? <Loader2 size={12} className="agent-spin" /> : <Brain size={12} />}
      </div>
      <div className="agent-dash-row-main">
        <div className="agent-dash-row-title">
          <span>{job.title}</span>
          {job.badge && <span className="agent-settings-tag">{job.badge}</span>}
          {running && <span className="agent-settings-meta">{pct}%</span>}
        </div>
        {running && (
          <div className="agent-dash-progress">
            <div className="agent-dash-progress-fill" style={{ width: `${Math.max(pct, 4)}%` }} />
          </div>
        )}
        {job.detail && <div className="agent-dash-row-sub">{job.detail}</div>}
        <div className="agent-dash-row-sub">{job.subtitle}</div>
      </div>
      {running && job.onStop && (
        <ActionBtn title="중지" onClick={job.onStop}>
          <Square size={11} />
        </ActionBtn>
      )}
    </div>
  );
}
