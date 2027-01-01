import { BackendCard, QuotaMeters } from 'agent-ui/react';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Field } from 'design-kit/core/inputs/field';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Select } from 'design-kit/core/inputs/select';
import { useEffect, useState } from 'react';
import { onUnexpectedError } from '../../../../base/common/event';
import { useObservable } from '../../../../base/browser/useObservable';
import { MODEL_LABEL, type BackendInfo, type DayUsage } from '../../../../platform/agentBackends/common/agentBackends';
import { dayOf } from '../../../../platform/agentBackends/common/usage';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { IAgentBackendsService } from '../../../services/agentBackends/common/agentBackends';
import { conditionOf } from '../common/agentSettings';
import { AgentPermissionsSection } from './agentPermissionsSection';

const number = new Intl.NumberFormat('ko', { maximumFractionDigits: 0 });
const time = new Intl.DateTimeFormat('ko', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** 실패는 알림으로 보인다. 되면 true */
function useAttempt() {
  const notifications = useService(INotificationService);
  return (work: Promise<void>, title: string): Promise<boolean> => work.then(() => true, (error: unknown) => (notifications.error(error, title), false));
}

/** 무엇으로 에이전트를 돌릴지, 지금 어떤지, 얼마나 남았는지 */
export function AgentSettingsTab() {
  const state = useObservable(useService(IAgentBackendsService).state);
  if (!state) return <p className="app-empty">불러오는 중</p>;
  return (
    <div className="app-agent-settings">
      <h2>에이전트 설정</h2>
      <p>고른 연결은 다음에 맡기는 일부터 씁니다. 하고 있는 일은 시작할 때의 연결로 끝냅니다.</p>
      {state.forced !== null && <p role="status">지금은 켤 때 정해 준 「{state.forced}」로만 돕니다. 여기서 고른 것은 쓰이지 않습니다.</p>}
      {state.backends.map((backend) => <Backend key={backend.id} backend={backend} selected={backend.id === state.selectedId} />)}
      <AgentPermissionsSection />
    </div>
  );
}

function Backend({ backend, selected }: { backend: BackendInfo; selected: boolean }) {
  const service = useService(IAgentBackendsService);
  const isChecking = useObservable(service.checking).has(backend.id);
  const entitlements = useService(IEntitlementService);
  const feature = backend.kind === 'acp' ? 'backend.acp' : 'backend.api';
  const isLocked = !useObservable(entitlements.state).features.includes(feature);
  const attempt = useAttempt();
  const { id, title, detail, fields, secret, missing, check, presets, account } = backend;
  const { condition, text } = conditionOf(backend);
  useEffect(() => void service.refreshQuota(id).catch(onUnexpectedError), [service, id]);
  const canUse = missing.length === 0;
  const currentCommand = fields.find((field) => field.id === 'command')?.value ?? '';
  const connectPreset = async (command: string) => {
    if (currentCommand.trim() !== command) {
      const saved = await attempt(service.configure(id, { fields: { command } }), '후보를 고르지 못했습니다');
      if (!saved) return;
    }
    await attempt(service.check(id), '연동하지 못했습니다');
  };
  return (
    <BackendCard
      title={title} detail={detail} selected={selected}
      status={isChecking ? 'checking' : condition} statusText={isChecking ? '확인하는 중' : text}
      onSelect={selected ? () => void attempt(service.select(null), '연결을 풀지 못했습니다') : isLocked ? () => entitlements.explain(feature) : canUse ? () => void attempt(service.select(id), '연결을 고르지 못했습니다') : undefined}
    >
      {presets.length > 0 && (
        <PresetCandidates
          presets={presets}
          currentCommand={currentCommand}
          disabled={isChecking}
          onSelect={(command) => void attempt(service.configure(id, { fields: { command } }), '후보를 고르지 못했습니다')}
          onConnect={(command) => void connectPreset(command)}
        />
      )}
      {fields.map((field) => <TextField key={field.id} {...field} onSave={(value) => attempt(service.configure(id, { fields: { [field.id]: value } }), '바꾸지 못했습니다')} />)}
      {secret && <SecretField {...secret} onSave={(value) => attempt(service.setSecret(id, value), '키를 보관하지 못했습니다')} />}
      <ModelField backend={backend} onSave={(model) => void attempt(service.configure(id, { model }), '모델을 바꾸지 못했습니다')} />
      <EffortField backend={backend} onSave={(effort) => void attempt(service.configure(id, { effort }), '추론 강도를 바꾸지 못했습니다')} />
      <div className="app-agent-check">
        <Button size="sm" variant="outline" disabled={isChecking || missing.some((each) => each !== MODEL_LABEL)} onClick={() => void attempt(service.check(id), '확인하지 못했습니다')}>
          {backend.kind === 'acp' ? (check?.ok ? '연동 다시 확인' : '연동하기') : '이어지는지 확인하기'}
        </Button>
        {check && <span role={check.ok ? 'status' : 'alert'}>{check.message} · {time.format(check.at)}</span>}
      </div>
      {account && (
        <AccountSection
          account={account}
          disabled={isChecking}
          onSignIn={(methodId) => void attempt(service.signIn(id, methodId), '로그인하지 못했습니다')}
          onSignOut={() => void attempt(service.signOut(id), '계정을 끊지 못했습니다')}
        />
      )}
      <Amounts backend={backend} />
    </BackendCard>
  );
}

function PresetCandidates({ presets, currentCommand, disabled, onSelect, onConnect }: {
  presets: BackendInfo['presets'];
  currentCommand: string;
  disabled: boolean;
  onSelect: (command: string) => void;
  onConnect: (command: string) => void;
}) {
  const active = presets.find((each) => each.command === currentCommand.trim()) ?? null;
  return (
    <div className="app-agent-presets" role="group" aria-label="ACP 에이전트 후보">
      <div className="app-agent-presets-head">
        <span>에이전트 후보</span>
        {active && !active.installed && <small>설치 안내: <code>{active.installHint}</code></small>}
      </div>
      <div className="app-agent-preset-grid">
        {presets.map((preset) => {
          const isCurrent = preset.command === currentCommand.trim();
          return (
            <div key={preset.id} className="app-agent-preset" data-active={isCurrent || undefined}>
              <Pressable
                className="app-agent-preset-pick"
                aria-pressed={isCurrent}
                disabled={disabled}
                onClick={() => onSelect(preset.command)}
              >
                <span className="app-agent-preset-title">
                  <strong>{preset.title}</strong>
                  <Badge variant={preset.installed ? 'success' : 'neutral'}>{preset.installed ? '설치됨' : '미설치'}</Badge>
                </span>
                <small>{preset.description}</small>
                <code>{preset.command}</code>
              </Pressable>
              {isCurrent && (
                <Button size="sm" variant="outline" disabled={disabled} onClick={() => onConnect(preset.command)}>연동하기</Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AccountSection({ account, disabled, onSignIn, onSignOut }: {
  account: NonNullable<BackendInfo['account']>;
  disabled: boolean;
  onSignIn: (methodId: string) => void;
  onSignOut: () => void;
}) {
  const identity = [account.accountLabel, account.accountEmail].filter(Boolean).join(' · ');
  return (
    <div className="app-agent-account">
      {identity && <span className="app-agent-account-id">계정: {identity}</span>}
      {account.state === 'needs_login' && (
        account.methods.length > 0
          ? account.methods.map((method) => (
            <Button key={method.id} size="sm" variant="primary" disabled={disabled} onClick={() => onSignIn(method.id)}>
              {method.name}
            </Button>
          ))
          : <span className="app-agent-hint">이 프로그램에서 직접 로그인한 뒤 다시 연동을 확인해 주세요</span>
      )}
      {account.state === 'ready' && account.canSignOut && (
        <Button size="sm" variant="ghost" disabled={disabled} onClick={onSignOut}>계정 끊기</Button>
      )}
    </div>
  );
}

function TextField({ label, placeholder, value, onSave }: BackendInfo['fields'][number] & { onSave: (value: string) => Promise<boolean> }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const save = () => {
    if (text.trim() !== value) void onSave(text.trim());
  };
  return (
    <Field>
      <Field.Label>{label}</Field.Label>
      <Input size="sm" value={text} placeholder={placeholder} spellCheck={false} onChange={(event) => setText(event.target.value)} onBlur={save} onKeyDown={(event) => event.key === 'Enter' && save()} />
    </Field>
  );
}

/** 넣은 키는 다시 보이지 않는다. 본체도 화면에 돌려주지 않는다 */
function SecretField({ label, required, isSet, onSave }: NonNullable<BackendInfo['secret']> & { onSave: (value: string | null) => Promise<boolean> }) {
  const [text, setText] = useState('');
  return (
    <form className="app-agent-secret" onSubmit={(event) => {
      event.preventDefault();
      if (text.trim() !== '') void onSave(text.trim()).then((saved) => saved && setText(''));
    }}>
      <Field>
        <Field.Label>{label}{!required && ' (없어도 됨)'}</Field.Label>
        <Input size="sm" type="password" autoComplete="off" value={text} placeholder={isSet ? '등록됨. 바꾸려면 새 키를 넣으세요' : '여기에 넣으세요'} onChange={(event) => setText(event.target.value)} />
        <Field.Description>이 컴퓨터에만 잠가서 보관합니다</Field.Description>
      </Field>
      <Button size="sm" type="submit" variant="outline" disabled={text.trim() === ''}>키 저장</Button>
      {isSet && <Button size="sm" type="button" variant="ghost" onClick={() => void onSave(null)}>키 지우기</Button>}
    </form>
  );
}

function ModelField({ backend: { models, model, check }, onSave }: { backend: BackendInfo; onSave: (model: string) => void }) {
  if (models.length === 0) return <p className="app-agent-hint">{check?.ok ? '모델은 저쪽이 고릅니다' : '확인하면 고를 수 있는 모델이 나옵니다'}</p>;
  return (
    <Field>
      <Field.Label>모델</Field.Label>
      <Select value={model} items={models.map(({ id, label }) => ({ value: id, label }))} onValueChange={(value) => value !== null && onSave(String(value))}>
        <Select.Trigger aria-label="모델"><Select.Value placeholder="저쪽이 고름" /></Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup><Select.List>{models.map(({ id, label }) => <Select.Item key={id} value={id}>{label}</Select.Item>)}</Select.List></Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select>
    </Field>
  );
}

const AUTO_EFFORT = '__auto__';
function EffortField({ backend: { efforts, effort }, onSave }: { backend: BackendInfo; onSave: (effort: string | null) => void }) {
  if (efforts.length === 0) return null;
  const items = [{ value: AUTO_EFFORT, label: '기본값' }, ...efforts.map(({ id, label }) => ({ value: id, label }))];
  return (
    <Field>
      <Field.Label>추론 강도</Field.Label>
      <Select value={effort ?? AUTO_EFFORT} items={items} onValueChange={(value) => onSave(value === AUTO_EFFORT || value === null ? null : String(value))}>
        <Select.Trigger aria-label="추론 강도"><Select.Value placeholder="기본값" /></Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup><Select.List>{items.map(({ value, label }) => <Select.Item key={value} value={value}>{label}</Select.Item>)}</Select.List></Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select>
    </Field>
  );
}

const sumOf = (days: readonly DayUsage[], pick: (day: DayUsage) => number) => days.reduce((sum, day) => sum + pick(day), 0);
/** 값마다 어디서 왔는지 적는다. 서버의 값과 앱이 센 값은 다를 수 있다 */
function Amounts({ backend: { kind, quota, quotaReading, context, usage } }: { backend: BackendInfo }) {
  const today = dayOf(Date.now());
  const rows = [{ label: '오늘', days: usage.filter(({ day }) => day === today) }, { label: '남아 있는 31일', days: usage }];
  return (
    <dl className="app-agent-amounts">
      <dt>남은 양{quota && quota.meters.length > 0 && <small>서버가 알려 준 값 · {time.format(quota.at)}</small>}{quotaReading !== 'idle' && <small role="status">{quotaReading === 'reading' ? '새로 읽는 중' : '새로 읽지 못했습니다'}</small>}</dt>
      <dd>{quota === null ? '아직 모름. 확인하거나 일을 맡기면 알 수 있습니다' : quota.meters.length === 0 ? '제공 안 함' : <QuotaMeters meters={quota.meters} />}</dd>
      {context && <><dt>마지막 대화가 차지한 크기<small>서버가 알려 준 값 · {time.format(context.at)}</small></dt><dd>{number.format(context.used)} / {number.format(context.size)} 토큰</dd></>}
      <dt>쓴 양<small>이 앱이 센 값</small></dt>
      <dd>
        {usage.length === 0 ? '아직 없음' : (
          <ul>{rows.map(({ label, days }) => {
            const unpriced = sumOf(days, (day) => day.unpricedCalls);
            const calls = sumOf(days, (day) => day.calls);
            return (
              <li key={label}>
                {label}: 모델 {number.format(calls)}번 · 보낸 {number.format(sumOf(days, ({ tokens }) => tokens.input))} · 받은 {number.format(sumOf(days, ({ tokens }) => tokens.output + tokens.reasoning))} 토큰
                {kind !== 'acp' && calls > 0 && (unpriced === calls ? ' · 값을 모르는 모델' : ` · 약 $${sumOf(days, (day) => day.cost).toFixed(2)}${unpriced > 0 ? ' + 값을 모르는 것' : ''}`)}
              </li>
            );
          })}</ul>
        )}
      </dd>
    </dl>
  );
}
