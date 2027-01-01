import { QuotaMeters } from 'agent-ui/react';
import type { Permission } from 'contracts';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Menu } from 'design-kit/core/overlays/menu';
import { Activity, Check, ChevronDown, Lock, RefreshCw, Settings2, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { onUnexpectedError } from '../../../../base/common/event';
import { useObservable } from '../../../../base/browser/useObservable';
import { type BackendEffort, type BackendInfo, type BackendModel, type DayUsage } from '../../../../platform/agentBackends/common/agentBackends';
import { dayOf } from '../../../../platform/agentBackends/common/usage';
import { ApprovalPolicySetting, ExecutionPolicySetting } from '../../../../platform/agentTasks/common/agentPermissions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { AppError } from '../../../../platform/ipc/common/appError';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { IAgentBackendsService } from '../../../services/agentBackends/common/agentBackends';
import { conditionOf, OpenAgentSettings } from '../../agentSettings/common/agentSettings';
import { IChatService } from '../common/chatService';

const number = new Intl.NumberFormat('ko');
const time = new Intl.DateTimeFormat('ko', { hour: 'numeric', minute: '2-digit' });
const sumOf = (days: readonly DayUsage[], pick: (day: DayUsage) => number) => days.reduce((sum, day) => sum + pick(day), 0);

function effortLabelOf(efforts: readonly BackendEffort[], id: string | null): string | null {
  if (id === null) return null;
  return efforts.find((each) => each.id === id)?.label ?? id;
}

function modelEffortsOf(backend: BackendInfo, model: BackendModel | null, isSelected: boolean): readonly BackendEffort[] {
  if (model?.efforts && model.efforts.length > 0) return model.efforts;
  if (isSelected && backend.efforts.length > 0) return backend.efforts;
  return [];
}

function backendLabelOf(backend: BackendInfo): string {
  return backend.kind === 'acp' && backend.check?.ok ? backend.check.message : backend.title;
}

/** 왼쪽 첨부 옆 모델·추론 강도·사용량 고르기 */
export function ModelPicker() {
  const backends = useService(IAgentBackendsService);
  const entitlements = useService(IEntitlementService);
  const commands = useService(ICommandService);
  const notifications = useService(INotificationService);
  const state = useObservable(backends.state);
  const selected = useObservable(backends.selected);
  const checking = useObservable(backends.checking);
  const features = useObservable(entitlements.state).features;
  if (!state) return null;

  const selectedModel = selected?.models.find(({ id }) => id === selected.model) ?? null;
  const activeEffort = selected ? effortLabelOf(selected.efforts, selected.effort) : null;
  const selectedName = selected ? backendLabelOf(selected) : null;
  const buttonText = state.forced !== null ? state.forced : (selectedModel?.label ?? selectedName ?? '연결 고르기');
  const title = state.forced !== null
    ? `켤 때 정한 것: ${state.forced}`
    : selected
      ? [selectedName, selectedModel?.label, activeEffort, conditionOf(selected).text].filter(Boolean).join(' · ')
      : '에이전트를 무엇으로 돌릴지 고릅니다';

  const runAction = async (work: Promise<void>) => {
    try {
      await work;
    } catch (error) {
      notifications.error(AppError.from(error).message);
    }
  };

  const pickModel = (backend: BackendInfo, modelId: string | null, effort?: string | null) =>
    runAction((async () => {
      if (state.selectedId !== backend.id) await backends.select(backend.id);
      const modelChanged = modelId !== null && backend.model !== modelId;
      const effortChanged = effort !== undefined && backend.effort !== effort;
      if (modelChanged || effortChanged) {
        await backends.configure(backend.id, {
          ...(modelChanged && { model: modelId }),
          ...(effort !== undefined && { effort }),
        });
      }
    })());

  const usableBackends = state.backends.filter((backend) => {
    const feature = backend.kind === 'acp' ? 'backend.acp' : 'backend.api';
    return backend.missing.length === 0 && features.includes(feature);
  });

  const isRefreshing = selected !== null && (selected.quotaReading === 'reading' || checking.has(selected.id));

  return (
    <Menu.Root onOpenChange={(open) => open && selected && void backends.refreshQuota(selected.id).catch(onUnexpectedError)}>
      <Menu.Trigger
        render={(
          <Button
            className="app-chat-picker app-chat-backend"
            size="xs"
            variant="ghost"
            title={title}
            aria-label={`에이전트 연결: ${title}`}
          />
        )}
      >
        <Sparkles size={12} className="app-picker-lead" />
        <span className="app-picker-label">{buttonText}</span>
        {activeEffort && <span className="app-picker-effort-pill">{activeEffort}</span>}
        <ChevronDown size={11} className="app-picker-caret" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="start" side="top">
          <Menu.Popup className="app-picker-popup app-model-picker-popup">
            {state.forced !== null ? (
              <div className="app-picker-note">켤 때 정한 연결({state.forced})로 실행합니다</div>
            ) : (
              <>
                <div className="app-picker-header">
                  <span>Model</span>
                  {selected && (
                    <Button
                      size="xs"
                      variant="ghost"
                      className="app-picker-refresh"
                      aria-label="사용량 새로고침"
                      title="사용량과 연결 상태를 새로 읽습니다"
                      disabled={isRefreshing}
                      onClick={() => void backends.refreshQuota(selected.id).catch(onUnexpectedError)}
                    >
                      <RefreshCw size={12} data-spinning={isRefreshing || undefined} />
                    </Button>
                  )}
                </div>

                {usableBackends.length === 0 ? (
                  <div className="app-picker-empty">연결된 에이전트가 없습니다. 아래 설정에서 연결해 주세요.</div>
                ) : (
                  usableBackends.map((backend) => {
                    const isSelectedBackend = backend.id === state.selectedId;
                    const displayTitle = backendLabelOf(backend);
                    return (
                      <Menu.Group key={backend.id}>
                        {usableBackends.length > 1 && (
                          <Menu.GroupLabel className="app-picker-group-label">{displayTitle}</Menu.GroupLabel>
                        )}
                        {backend.models.length === 0 ? (
                          <BackendEffortItem
                            label={displayTitle}
                            checked={isSelectedBackend}
                            efforts={backend.efforts}
                            activeEffort={isSelectedBackend ? backend.effort : null}
                            onSelect={() => void pickModel(backend, null)}
                            onSelectEffort={(effort) => void pickModel(backend, null, effort)}
                          />
                        ) : (
                          backend.models.map((model) => {
                            const isSelectedModel = isSelectedBackend && backend.model === model.id;
                            const efforts = modelEffortsOf(backend, model, isSelectedModel);
                            return (
                              <BackendEffortItem
                                key={`${backend.id}/${model.id}`}
                                label={model.label}
                                checked={isSelectedModel}
                                efforts={efforts}
                                activeEffort={isSelectedModel ? backend.effort : null}
                                onSelect={() => void pickModel(backend, model.id)}
                                onSelectEffort={(effort) => void pickModel(backend, model.id, effort)}
                              />
                            );
                          })
                        )}
                      </Menu.Group>
                    );
                  })
                )}

                {selected && (
                  <>
                    <Menu.Separator />
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger className="app-picker-item">
                        <span className="app-picker-item-main">
                          <Activity size={13} />
                          <span>사용량 보기</span>
                        </span>
                      </Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner align="start" side="left">
                          <Menu.Popup className="app-picker-popup app-usage-popup">
                            <UsageSummary backend={selected} />
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
                  </>
                )}
              </>
            )}

            <Menu.Separator />
            <div className="app-picker-footer">
              <span className="app-picker-status" title={selected ? `${backendLabelOf(selected)} · ${conditionOf(selected).text}` : undefined}>
                {selected ? `${backendLabelOf(selected)} · ${conditionOf(selected).text}` : '연결된 에이전트 없음'}
              </span>
              <Menu.Item className="app-picker-settings-item" onClick={() => commands.run(OpenAgentSettings)}>
                <Settings2 size={12} />
                <span>에이전트 설정</span>
              </Menu.Item>
            </div>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

interface BackendEffortItemProps {
  label: string;
  checked: boolean;
  efforts: readonly BackendEffort[];
  activeEffort: string | null;
  onSelect: () => void;
  onSelectEffort: (effort: string | null) => void;
}

function BackendEffortItem({ label, checked, efforts, activeEffort, onSelect, onSelectEffort }: BackendEffortItemProps) {
  const effortLabel = effortLabelOf(efforts, activeEffort);
  if (efforts.length === 0) {
    return (
      <Menu.Item className="app-picker-item" onClick={onSelect}>
        <span className="app-picker-item-main">
          <span className="app-picker-item-title">{label}</span>
        </span>
        {checked && <Check size={13} className="app-picker-check" />}
      </Menu.Item>
    );
  }
  return (
    <Menu.SubmenuRoot>
      <Menu.SubmenuTrigger className="app-picker-item" onClick={onSelect}>
        <span className="app-picker-item-main">
          <span className="app-picker-item-title">{label}</span>
          {effortLabel && <span className="app-picker-effort-badge">{effortLabel}</span>}
        </span>
        {checked && <Check size={13} className="app-picker-check" />}
      </Menu.SubmenuTrigger>
      <Menu.Portal>
        <Menu.Positioner align="start" side="left">
          <Menu.Popup className="app-picker-popup app-effort-popup">
            <Menu.Group>
              <Menu.GroupLabel>추론 강도</Menu.GroupLabel>
              <Menu.Item className="app-picker-item" onClick={() => onSelectEffort(null)}>
                <span className="app-picker-item-main">기본값</span>
                {checked && activeEffort === null && <Check size={13} className="app-picker-check" />}
              </Menu.Item>
              {efforts.map((effort) => (
                <Menu.Item key={effort.id} className="app-picker-item" onClick={() => onSelectEffort(effort.id)}>
                  <span className="app-picker-item-main">{effort.label}</span>
                  {checked && activeEffort === effort.id && <Check size={13} className="app-picker-check" />}
                </Menu.Item>
              ))}
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.SubmenuRoot>
  );
}

function UsageSummary({ backend }: { backend: BackendInfo }) {
  const { kind, quota, quotaReading, context, usage } = backend;
  const title = backendLabelOf(backend);
  const today = dayOf(Date.now());
  const todayDays = usage.filter(({ day }) => day === today);
  const calls = sumOf(todayDays, (day) => day.calls);
  const input = sumOf(todayDays, ({ tokens }) => tokens.input);
  const output = sumOf(todayDays, ({ tokens }) => tokens.output + tokens.reasoning);
  const cost = sumOf(todayDays, (day) => day.cost);
  const unpriced = sumOf(todayDays, (day) => day.unpricedCalls);

  return (
    <div className="app-usage-summary">
      <div className="app-usage-head">
        <strong>Usage</strong>
        <small>{title}</small>
      </div>
      {quota && quota.meters.length > 0 ? (
        <div className="app-usage-section">
          <QuotaMeters meters={quota.meters} />
          <small className="app-usage-time">기준 시각 · {time.format(quota.at)}</small>
        </div>
      ) : (
        <p className="app-usage-muted">
          {quotaReading === 'reading'
            ? '남은 양을 읽는 중입니다…'
            : quotaReading === 'failed'
              ? '남은 양을 새로 읽지 못했습니다'
              : '서버가 남은 양을 알려 주지 않습니다'}
        </p>
      )}
      {context && (
        <div className="app-usage-stat">
          <span>마지막 대화 컨텍스트</span>
          <span>{number.format(context.used)} / {number.format(context.size)}</span>
        </div>
      )}
      <div className="app-usage-stat">
        <span>오늘 사용량</span>
        <span>
          {calls === 0
            ? '아직 없음'
            : `${number.format(calls)}회 · ${number.format(input + output)} 토큰${kind !== 'acp' && unpriced < calls ? ` · 약 $${cost.toFixed(2)}` : ''}`}
        </span>
      </div>
    </div>
  );
}

/** 오른쪽 보내기 옆 로컬 권한 고르기 */
export function PermissionsPicker() {
  const chat = useService(IChatService);
  const settings = useService(ISettingsService);
  const commands = useService(ICommandService);
  const { permission } = useObservable(chat.options);
  const execution = useObservable(settings.observe(ExecutionPolicySetting));
  const approval = useObservable(settings.observe(ApprovalPolicySetting));

  const askDefault = execution === 'ask' || approval === 'review';
  const immediateDefault = execution === 'auto' && approval === 'immediate';

  const items: readonly {
    id: Permission;
    label: string;
    detail: string;
    fromSettings: boolean;
    icon: typeof Lock;
  }[] = [
    {
      id: 'read_only',
      label: '읽기만',
      detail: '문서를 고치지 않고 읽기·조회만 수행합니다',
      fromSettings: false,
      icon: Lock,
    },
    {
      id: 'ask',
      label: '승인받고 고치기',
      detail: execution === 'ask'
        ? '중요 도구 실행과 문서 수정 모두 승인받은 뒤 반영합니다'
        : approval === 'review'
          ? '도구는 자율 실행하고, 문서 수정·삭제는 승인 후 반영합니다'
          : '설정에 따라 승인 없이 바로 반영할 수도 있습니다',
      fromSettings: askDefault,
      icon: ShieldCheck,
    },
    {
      id: 'allow_edits',
      label: '바로 고치기',
      detail: '도구 자율 실행 · 승인을 기다리지 않고 바로 저장합니다',
      fromSettings: immediateDefault,
      icon: ShieldAlert,
    },
  ];

  const active = items.find((item) => item.id === permission) ?? items[1];
  const ActiveIcon = active.icon;

  return (
    <Menu.Root>
      <Menu.Trigger
        render={(
          <Button
            className="app-chat-picker app-chat-permission"
            size="xs"
            variant="ghost"
            aria-label={`고칠 권한: ${active.label}`}
            title={active.detail}
          />
        )}
      >
        <ActiveIcon size={12} className="app-picker-lead" />
        <span className="app-picker-label">{active.label}</span>
        <ChevronDown size={11} className="app-picker-caret" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" side="top">
          <Menu.Popup className="app-picker-popup app-permissions-popup">
            <Menu.Group>
              <Menu.GroupLabel>로컬 권한</Menu.GroupLabel>
              {items.map(({ id, label, detail, fromSettings, icon: ItemIcon }) => (
                <Menu.Item key={id} className="app-choice app-picker-perm-item" onClick={() => chat.setOptions({ permission: id })}>
                  <ItemIcon size={14} className="app-picker-perm-icon" />
                  <span className="app-picker-perm-body">
                    <span className="app-picker-perm-title">
                      {label}
                      {fromSettings && <Badge variant="outline">기본 설정</Badge>}
                    </span>
                    <small>{detail}</small>
                  </span>
                  {permission === id && <Check size={13} className="app-picker-check" />}
                </Menu.Item>
              ))}
            </Menu.Group>
            <Menu.Separator />
            <Menu.Item className="app-picker-item app-picker-settings-link" onClick={() => commands.run(OpenAgentSettings)}>
              <span className="app-picker-item-main">
                <Settings2 size={12} />
                <span>권한 · 웹 설정 열기</span>
              </span>
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
