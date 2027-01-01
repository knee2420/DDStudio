import { Button } from 'design-kit/core/inputs/button';
import { Select } from 'design-kit/core/inputs/select';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ListTraces, parseTrace, ReadTrace, type TraceEntry, type TraceInfo } from '../../../../platform/agentTrace/common/agentTrace';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { checkTrace, type Check, type Verdict } from '../common/checkTrace';
import { readTurns, type Exchange, type Round, type ToolRun, type Turn } from '../common/readRounds';

const number = new Intl.NumberFormat('ko');
const time = new Intl.DateTimeFormat('ko', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const VERDICT: Readonly<Record<Verdict, string>> = { ok: '맞음', bad: '어긋남', warn: '살펴볼 것', none: '볼 것 없음' };
const CHANNEL: Readonly<Record<Exchange['channel'], string>> = { http: 'API', adk: 'API (ADK)', acp: 'ACP', mcp: '도구 서버 (MCP)' };
const toJson = (value: unknown) => JSON.stringify(value, null, 2) ?? '';

/** 모델에 보낸 것과 돌아온 것을 원문으로 보고, 맞게 돌았는지 견준다 */
export function AgentTraceTab() {
  const channel = useService(IWorkbenchChannel);
  const notifications = useService(INotificationService);
  const [traces, setTraces] = useState<readonly TraceInfo[] | null | undefined>();
  const [picked, setPicked] = useState<string | null>(null);
  const [read, setRead] = useState<{ traceId: string; entries: readonly TraceEntry[] } | null>(null);
  const traceId = picked ?? traces?.[0]?.traceId ?? null;

  const refresh = useCallback(async () => {
    try {
      setTraces((await channel.call(ListTraces, {})).traces);
      setPicked(null);
    } catch (error) {
      notifications.error(error, '기록을 불러오지 못했습니다');
    }
  }, [channel, notifications]);
  useEffect(() => void refresh(), [refresh]);
  useEffect(() => {
    if (traceId === null) return;
    let isStale = false;
    channel.call(ReadTrace, { traceId }).then(({ text }) => isStale || setRead({ traceId, entries: parseTrace(text) }), (error: unknown) => isStale || notifications.error(error, '기록을 읽지 못했습니다'));
    return () => void (isStale = true);
    // 목록을 새로 받으면 하던 일의 뒷부분도 다시 읽는다
  }, [channel, notifications, traceId, traces]);

  if (traces === undefined) return <p className="app-empty">불러오는 중</p>;
  if (traces === null) return <p className="app-empty">원문을 남기지 않는 중입니다. 개발 중이거나 --telemetry로 켰을 때만 남깁니다</p>;
  return (
    <div className="app-trace">
      <header>
        <h2>에이전트 들여다보기</h2>
        <Button size="sm" variant="outline" onClick={() => void refresh()}>새로 읽기</Button>
      </header>
      <p>모델에 보낸 것과 돌아온 것이 원문 그대로 이 컴퓨터에만 남습니다. 최근 20번만 두고 지웁니다.</p>
      {traces.length === 0 ? <p>아직 맡긴 일이 없습니다</p> : (
        <Select value={traceId} items={traces.map((trace) => ({ value: trace.traceId, label: labelOf(trace) }))} onValueChange={(value) => setPicked(value === null ? null : String(value))}>
          <Select.Trigger aria-label="맡긴 일"><Select.Value /></Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup><Select.List>{traces.map((trace) => <Select.Item key={trace.traceId} value={trace.traceId}>{labelOf(trace)}</Select.Item>)}</Select.List></Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select>
      )}
      {/* 다른 것을 고른 직후에는 앞의 것이 남아 있다 */ read?.traceId === traceId && <Trace key={traceId} entries={read.entries} />}
    </div>
  );
}
const labelOf = ({ at, prompt }: TraceInfo) => `${time.format(at)} · ${prompt.split('\n', 1)[0]!.slice(0, 60)}`;

function Trace({ entries }: { entries: readonly TraceEntry[] }) {
  const turns = useMemo(() => readTurns(entries), [entries]);
  const checks = useMemo(() => checkTrace(entries), [entries]);
  const begin = entries.find((entry) => entry.kind === 'begin');
  const launch = entries.find((entry) => entry.kind === 'launch');
  const isEnded = entries.some(({ kind }) => kind === 'end');
  const isAcp = turns.some(({ rounds }) => rounds.some(({ sent }) => sent.channel === 'acp'));
  return (
    <>
      {launch && <p>연결: {launch.backendId} · 모델: {launch.model ?? '저쪽이 고름'}{begin && ` · 준비 ${number.format(launch.at - begin.at)}ms`}{!isEnded && ' · 아직 하는 중'}</p>}
      {!launch && turns.length === 0 && <p role="note">{isEnded ? '에이전트에게 가기 전에 끝난 일입니다. 보낸 것이 없습니다' : '에이전트를 부르기 전입니다'}</p>}
      {isAcp && <p role="note">ACP는 우리가 보낸 것과 돌아온 것까지만 보입니다. 저쪽 프로그램이 안에서 덧붙이는 글과, 모델을 몇 번 부르는지는 알 수 없습니다.</p>}
      <Checks checks={checks} />
      {turns.map((turn) => <TurnView key={turn.start.turn} turn={turn} />)}
    </>
  );
}

function Checks({ checks }: { checks: readonly Check[] }) {
  const count = (verdict: Verdict) => checks.filter((check) => check.verdict === verdict).length;
  return (
    <section className="app-trace-checks" aria-label="점검">
      <h3>점검 <small>맞음 {count('ok')} · 어긋남 {count('bad')} · 살펴볼 것 {count('warn')} · 볼 것 없음 {count('none')}</small></h3>
      {[...new Set(checks.map(({ group }) => group))].map((group) => (
        <div key={group}>
          <h4>{group}</h4>
          <ul>
            {checks.filter((check) => check.group === group).map(({ id, title, verdict, details }) => (
              <li key={id} data-check={id} data-verdict={verdict}>
                <b>{VERDICT[verdict]}</b>
                <span>{title}{details.map((detail) => <small key={detail}>{detail}</small>)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function TurnView({ turn }: { turn: Turn }) {
  const { start, rounds, others, tools, steers, error } = turn;
  return (
    <section className="app-trace-turn" aria-label={`${start.recipe === 'helper' ? '보조' : '맨 위 에이전트'} ${start.turn}번째`}>
      <h3>{start.recipe === 'helper' ? '보조' : '맨 위 에이전트'} · {start.turn}번째 맡김 <small>{rounds.length}바퀴 · 도구 {tools.length}번</small></h3>
      <Composition turn={turn} />
      {others.length > 0 && <Fold title="잇고 인사한 것" note={`${others.length}개`}>{() => others.map((exchange, index) => <Raw key={index} exchange={exchange} />)}</Fold>}
      <ol>{rounds.map((round, index) => <RoundView key={index} round={round} number={index + 1} tools={tools} />)}</ol>
      {steers.map(({ text }, index) => <p key={index}>도중에 더한 말: {text}</p>)}
      {tools.length > 0 && <Fold title="앱이 실행한 도구" note={`${tools.length}번`}>{() => tools.map((tool, index) => <ToolView key={index} tool={tool} />)}</Fold>}
      {error !== null && <p role="alert">{error}</p>}
    </section>
  );
}

/** 첫 부탁이 무엇으로 채워졌는지. 긴 것이 한눈에 보이게 막대로 */
function Composition({ turn: { start, rounds } }: { turn: Turn }) {
  const pieces = [
    ...start.parts.map(({ source, name, text }) => ({ name, text, source: { pack: '규칙 팩', task: '권한', workspace: '작업 폴더' }[source] })),
    ...(start.history.length > 0 ? [{ name: `앞 대화 ${start.history.length}마디`, source: '대화', text: start.history.map(({ role, text }) => `[${role}] ${text}`).join('\n\n') }] : []),
    { name: '부탁과 붙인 것', source: '대화', text: start.prompt },
  ];
  const toolChars = rounds[0]?.toolChars ?? 0;
  const total = pieces.reduce((sum, { text }) => sum + text.length, toolChars) || 1;
  const row = (name: string, source: string, size: number) => <span className="app-trace-piece"><small>{source}</small><span>{name}</span><i aria-hidden style={{ inlineSize: `${(size / total) * 100}%` }} /><small>{number.format(size)}자</small></span>;
  return (
    <div className="app-trace-composition" role="group" aria-label="보낸 글의 구성">
      {pieces.map(({ name, source, text }, index) => <Fold key={index} title={row(name, source, text.length)}>{() => <pre>{text}</pre>}</Fold>)}
      <Fold title={row(`도구 ${start.tools.length}개의 설명`, '도구', toolChars)}>{() => <pre>{start.tools.map(({ name, description, effect }) => `${name} (${effect === 'read' ? '읽기' : '바꾸기'})\n  ${description}`).join('\n')}</pre>}</Fold>
    </div>
  );
}

function RoundView({ round, number: index, tools }: { round: Round; number: number; tools: readonly ToolRun[] }) {
  const { sent, received, thought, answer, calls } = round;
  const took = received.length > 0 ? received.at(-1)!.at - sent.at : null;
  return (
    <li aria-label={`${index}바퀴`}>
      <h4>{index}바퀴 <small>{CHANNEL[sent.channel]}{took !== null && ` · ${number.format(took)}ms`}</small></h4>
      {thought && <p><small>생각</small>{thought}</p>}
      {calls.map((call, at) => {
        const run = tools.find(({ input }) => toJson(input) === toJson(call.input));
        return <p key={at}><small>행동</small><code>{call.name}</code> {JSON.stringify(call.input).slice(0, 160)}{run && !run.ok && ` → 실패: ${run.error}`}</p>;
      })}
      {answer && <p><small>답</small>{answer}</p>}
      <Raw exchange={sent} />
      {received.length === 0 ? <p>돌아온 것이 없습니다</p> : received.map((exchange, at) => <Raw key={at} exchange={exchange} />)}
    </li>
  );
}

function ToolView({ tool: { name, input, ok, output, error, durationMs } }: { tool: ToolRun }) {
  return <Fold title={<code>{name}</code>} note={`${ok ? '됨' : '실패'} · ${number.format(durationMs)}ms`}>{() => <pre>{`받은 값\n${toJson(input)}\n\n${ok ? `결과\n${toJson(output)}` : `실패\n${error}`}`}</pre>}</Fold>;
}
const Raw = ({ exchange: { direction, channel, name, body, at } }: { exchange: Exchange }) => (
  <Fold title={`${direction === 'sent' ? '보낸 원문' : '돌아온 원문'} · ${name}`} note={`${CHANNEL[channel]} · ${time.format(at)}`}>{() => <pre>{toJson(body)}</pre>}</Fold>
);

/** 원문은 길다. 펼칠 때 그린다 */
function Fold({ title, note, children }: { title: ReactNode; note?: string; children: () => ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Disclosure open={isOpen} onOpenChange={setIsOpen} summary={<>{title}{note && <small>{note}</small>}</>}>
      {isOpen && children()}
    </Disclosure>
  );
}
