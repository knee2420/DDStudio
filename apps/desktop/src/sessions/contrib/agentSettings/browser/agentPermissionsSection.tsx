import { Button } from 'design-kit/core/inputs/button';
import { Field } from 'design-kit/core/inputs/field';
import { Input } from 'design-kit/core/inputs/input';
import { Select } from 'design-kit/core/inputs/select';
import { Switch } from 'design-kit/core/inputs/switch';
import { useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ApprovalPolicySetting, ConfirmOutsideScopeSetting, ConfirmTrashSetting, ExecutionPolicySetting } from '../../../../platform/agentTasks/common/agentPermissions';
import { AgentGrantsChanged, ListAgentGrants, RevokeAgentGrant, type AgentGrant } from '../../../../platform/agentTasks/common/agentTasks';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService, type Setting } from '../../../../platform/settings/common/settings';
import { AllowWebGrant, ListWebGrants, RevokeWebGrant, SignOutOfWeb, WebGrantsChanged, type WebGrant, type WebGrantKind } from '../../../../workbench/contrib/webCrawl/common/webCrawl';

const TOOL_LABELS: Readonly<Record<string, string>> = {
  'workspace.createFolder': '폴더 만들기',
  'workspace.createDocument': '새 문서 만들기',
  'workspace.move': '파일·폴더 옮기기',
  'workspace.copy': '파일 복사하기',
  'workspace.saveImage': '캡처 그림 저장',
  'web.save': '웹 PDF·파일 저장',
  'web.search': '웹에서 찾기',
  'web.read': '웹 페이지 읽기',
  'web.crawl': '사이트 여러 쪽 읽기',
  'web.openPage': '웹 페이지 열어 보기',
};

const WEB_KIND_LABELS: Readonly<Record<WebGrantKind, string>> = {
  read: '페이지 읽기·열기',
  inside: '로컬·사내망 주소 열기',
  press: '묻지 않고 버튼 누르기',
  type: '묻지 않고 글 입력',
};
const WEB_KINDS = Object.keys(WEB_KIND_LABELS) as WebGrantKind[];
/** 사이트에 딸린 허락은 아래의 웹 목록에서 거둔다. `web.press:example.com` */
const isSiteGrant = (subject: string) => /^web\.\w+:/.test(subject);

export function AgentPermissionsSection() {
  const settings = useService(ISettingsService);
  const channel = useService(IWorkbenchChannel);
  const notifications = useService(INotificationService);

  const execution = useObservable(settings.observe(ExecutionPolicySetting));
  const approval = useObservable(settings.observe(ApprovalPolicySetting));
  const confirmTrash = useObservable(settings.observe(ConfirmTrashSetting));
  const confirmOutside = useObservable(settings.observe(ConfirmOutsideScopeSetting));

  const [toolGrants, setToolGrants] = useState<readonly AgentGrant[]>([]);
  const [webGrants, setWebGrants] = useState<readonly WebGrant[]>([]);
  const [siteInput, setSiteInput] = useState('');
  const [kindInput, setKindInput] = useState<WebGrantKind>('read');

  const refreshGrants = () => {
    void channel.call(ListAgentGrants, {}).then(({ grants }) => setToolGrants(grants.filter(({ subject }) => !isSiteGrant(subject)))).catch((error: unknown) => notifications.error(error));
    void channel.call(ListWebGrants, {}).then(({ grants }) => setWebGrants(grants)).catch((error: unknown) => notifications.error(error));
  };

  useEffect(() => {
    refreshGrants();
    const a = channel.on(AgentGrantsChanged, refreshGrants);
    const w = channel.on(WebGrantsChanged, refreshGrants);
    return () => {
      a.dispose();
      w.dispose();
    };
  }, [channel]);

  const runAction = (work: Promise<unknown>, okMessage?: string) => {
    void work.then(() => {
      refreshGrants();
      if (okMessage) notifications.info(okMessage);
    }).catch((error: unknown) => notifications.error(error));
  };

  const addWebGrant = () => {
    const raw = siteInput.trim();
    if (!raw) return;
    runAction(
      channel.call(AllowWebGrant, { kind: kindInput, site: raw }).then(() => setSiteInput('')),
      '웹 사이트 허용 규칙을 저장했습니다',
    );
  };

  const groupedWeb = [...Map.groupBy(webGrants, (grant) => grant.site)];

  return (
    <section className="app-agent-permissions" aria-label="권한 및 웹 허용">
      <h3>권한 및 승인 정책</h3>
      <p className="app-agent-hint">에이전트가 도구를 실행할 때의 자율권과, 결과물을 작업 폴더에 반영하기 전 승인 여부를 따로 정합니다.</p>

      <div className="app-agent-policy-grid">
        <PolicySelect
          label="도구 실행 방식"
          detail="자율 실행이면 파일 작업을 도중에 묻지 않고 끝까지 진행합니다."
          setting={ExecutionPolicySetting}
          value={execution}
          choices={[
            { value: 'auto', label: '자율 실행 (권장)' },
            { value: 'ask', label: '민감·파일 작업마다 묻기' },
          ]}
        />
        <PolicySelect
          label="결과물 반영 승인"
          detail="검토 후 승인이면 고친 글, 그림, 받은 파일, 삭제를 승인할 때 작업 폴더에 반영합니다. 새 문서, 복사, 옮기기는 바로 반영하고, 마음에 들지 않는 것은 「변경 사항」에서 하나씩 마지막 커밋으로 되돌립니다."
          setting={ApprovalPolicySetting}
          value={approval}
          choices={[
            { value: 'review', label: '검토 후 승인 (권장)' },
            { value: 'immediate', label: '승인 없이 바로 저장' },
          ]}
        />
      </div>

      <div className="app-agent-toggles">
        <PolicyToggle
          label="즉시 휴지통 삭제 전 확인"
          detail="승인 대기에 두지 않고 바로 휴지통으로 보낼 때 매번 확인합니다."
          setting={ConfirmTrashSetting}
          checked={confirmTrash}
        />
        <PolicyToggle
          label="맡긴 범위 밖 변경 전 확인"
          detail="맡긴 폴더나 문서가 아닌 파일을 옮기거나 버릴 때, 그 밖의 자리에 그림을 저장할 때 매번 확인합니다."
          setting={ConfirmOutsideScopeSetting}
          checked={confirmOutside}
        />
      </div>

      <div className="app-agent-grant-box">
        <div className="app-agent-grant-head">
          <div>
            <h4>항상 허용된 도구 (현재 작업 폴더)</h4>
            <p className="app-agent-hint">작업 중 「항상 허용」을 눌러 저장된 도구 목록입니다.</p>
          </div>
          {toolGrants.length > 0 && (
            <Button size="xs" variant="outline" onClick={() => runAction(Promise.all(toolGrants.map(({ subject }) => channel.call(RevokeAgentGrant, { subject }))), '도구 항상 허용을 모두 거두었습니다')}>
              모두 초기화
            </Button>
          )}
        </div>
        {toolGrants.length === 0 ? (
          <p className="app-agent-empty-grant">저장된 도구 항상 허용이 없습니다.</p>
        ) : (
          <ul className="app-agent-grant-list">
            {toolGrants.map(({ subject }) => (
              <li key={subject}>
                <span>{TOOL_LABELS[subject] ?? subject} <small>({subject})</small></span>
                <Button size="xs" variant="ghost" aria-label={`${subject} 허락 거두기`} onClick={() => runAction(channel.call(RevokeAgentGrant, { subject }))}>
                  거두기
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="app-agent-grant-box">
        <div className="app-agent-grant-head">
          <div>
            <h4>허용된 웹사이트 및 로그인 주소</h4>
            <p className="app-agent-hint">신뢰하는 주소나 로컬 개발 서버를 등록해 두면 매번 묻지 않습니다. 내 계정으로 열거나 조작할 때와 보고 있는 웹 탭을 읽을 때는 등록해도 묻습니다.</p>
          </div>
          <Button size="xs" variant="outline" onClick={() => runAction(channel.call(SignOutOfWeb, {}), '웹에서 모두 로그아웃했습니다')}>
            웹에서 모두 로그아웃
          </Button>
        </div>

        <div className="app-agent-web-add">
          <Input
            size="sm"
            aria-label="허용할 웹 주소"
            placeholder="예: localhost:5190 또는 notion.so"
            value={siteInput}
            spellCheck={false}
            onChange={(event) => setSiteInput(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && addWebGrant()}
          />
          <Select value={kindInput} items={WEB_KINDS.map((value) => ({ value, label: WEB_KIND_LABELS[value] }))} onValueChange={(next) => next !== null && setKindInput(next as WebGrantKind)}>
            <Select.Trigger aria-label="허용할 웹 권한 종류"><Select.Value /></Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.List>
                    {WEB_KINDS.map((kind) => (
                      <Select.Item key={kind} value={kind}>{WEB_KIND_LABELS[kind]}</Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select>
          <Button size="sm" variant="outline" disabled={!siteInput.trim()} onClick={addWebGrant}>
            허용 추가
          </Button>
        </div>

        {groupedWeb.length === 0 ? (
          <p className="app-agent-empty-grant">항상 허용된 웹사이트 주소가 없습니다.</p>
        ) : (
          <ul className="app-agent-grant-list">
            {groupedWeb.map(([site, caps]) => (
              <li key={site} className="app-agent-web-site-row">
                <div className="app-agent-web-site-name">{site}</div>
                <div className="app-agent-web-caps">
                  {caps.map(({ kind, signedIn }) => (
                    <span key={`${kind}:${signedIn}`} className="app-agent-web-cap">
                      <span>{kind === 'read' && signedIn ? '내 계정으로 읽기' : WEB_KIND_LABELS[kind]}</span>
                      <Button
                        size="xs"
                        variant="ghost"
                        aria-label={`${site} ${WEB_KIND_LABELS[kind]} 허락 거두기`}
                        onClick={() => runAction(channel.call(RevokeWebGrant, { kind, site }))}
                      >
                        거두기
                      </Button>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function PolicySelect<T extends string>({ label, detail, setting, value, choices }: { label: string; detail: string; setting: Setting<T>; value: T; choices: readonly { value: T; label: string }[] }) {
  const settings = useService(ISettingsService);
  return (
    <Field className="app-agent-policy-row">
      <div className="app-agent-policy-copy">
        <Field.Label>{label}</Field.Label>
        <p className="app-agent-hint">{detail}</p>
      </div>
      <Select value={value} items={choices.map(({ value: id, label: text }) => ({ value: id, label: text }))} onValueChange={(next) => next !== null && settings.set(setting, next as T)}>
        <Select.Trigger aria-label={label}><Select.Value /></Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.List>
                {choices.map((choice) => (
                  <Select.Item key={choice.value} value={choice.value}>{choice.label}</Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select>
    </Field>
  );
}

function PolicyToggle({ label, detail, setting, checked }: { label: string; detail: string; setting: Setting<boolean>; checked: boolean }) {
  const settings = useService(ISettingsService);
  return (
    <div className="app-agent-policy-row">
      <div className="app-agent-policy-copy">
        <strong>{label}</strong>
        <p className="app-agent-hint">{detail}</p>
      </div>
      <Switch aria-label={label} checked={checked} onCheckedChange={(next) => settings.set(setting, next)} />
    </div>
  );
}
