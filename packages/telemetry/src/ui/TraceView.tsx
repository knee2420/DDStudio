import { Pressable } from 'design-kit/core/inputs/pressable';
import './traceView.css';
import { Badge } from 'design-kit/core/display/badge';
import { useMemo, useState } from 'react';
import type { LogRecord, SpanRecord, TelemetryRecord } from '../contract/records';
import { buildTraces, type SpanNode, type Trace } from '../core/stats';
import { formatMs, messagesFor, type Language, type Translate } from './messages';

export interface TraceViewProps {
  records: readonly TelemetryRecord[];
  language?: Language;
}

const MAX_TRACES = 100;
const MAX_ROWS = 400;

interface Row {
  node: SpanNode;
  depth: number;
}
const flatten = (nodes: readonly SpanNode[], depth = 0): Row[] => nodes.flatMap((node) => [{ node, depth }, ...flatten(node.children, depth + 1)]);

/** 한 흐름을 고르면 무엇이 언제 시작해 얼마나 걸렸는지 막대로 보인다 */
export function TraceView({ records, language = 'ko' }: TraceViewProps) {
  const t = messagesFor(language);
  const traces = useMemo(() => buildTraces(records), [records]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [spanId, setSpanId] = useState<string | null>(null);
  const trace = traces.find(({ traceId }) => traceId === chosen) ?? traces[0];
  if (!trace) return <p className="dd-tm-empty">{t('none')}</p>;
  return (
    <div className="dd-tm">
      <ul className="dd-tm-traces" aria-label={t('traces')}>
        {traces.slice(0, MAX_TRACES).map((item) => (
          <li key={item.traceId}>
            <Pressable aria-current={item === trace || undefined} onClick={() => (setChosen(item.traceId), setSpanId(null))}>
              <span className="dd-tm-name">{item.roots[0]!.span.name}</span>
              <small>{formatMs(item.durationMs)} · {t('steps', { count: item.spanCount })}</small>
              <Status span={item.roots[0]!.span} t={t} />
            </Pressable>
          </li>
        ))}
        {traces.length > MAX_TRACES && <li className="dd-tm-empty">{t('more', { count: traces.length - MAX_TRACES })}</li>}
      </ul>
      <Waterfall trace={trace} spanId={spanId} onSelect={setSpanId} logs={records.filter((record): record is LogRecord => record.kind === 'log' && record.traceId === trace.traceId)} t={t} />
    </div>
  );
}

function Status({ span, t }: { span: SpanRecord; t: Translate }) {
  if (span.status === 'ok') return null;
  return <Badge variant={span.status === 'error' ? 'danger' : 'neutral'}>{t(span.status === 'error' ? 'error' : 'cancelled')}</Badge>;
}

function Waterfall({ trace, spanId, onSelect, logs, t }: { trace: Trace; spanId: string | null; onSelect: (id: string) => void; logs: readonly LogRecord[]; t: Translate }) {
  const rows = useMemo(() => flatten(trace.roots), [trace]);
  const picked = rows.find(({ node }) => node.span.spanId === spanId)?.node;
  const percent = (ms: number) => `${trace.durationMs > 0 ? (ms / trace.durationMs) * 100 : 100}%`;
  return (
    <div className="dd-tm-main">
      <ul className="dd-tm-rows" aria-label={t('waterfall')}>
        {rows.slice(0, MAX_ROWS).map(({ node, depth }) => {
          const { span } = node;
          return (
            <li key={span.spanId}>
              <Pressable data-status={span.status} aria-pressed={node === picked} onClick={() => onSelect(span.spanId)}>
                <span className="dd-tm-name" style={{ paddingInlineStart: depth * 14 }} title={span.name}>{span.name}</span>
                <span className="dd-tm-track"><i style={{ insetInlineStart: percent(span.at - trace.at), inlineSize: percent(span.durationMs) }} /></span>
                <small>{formatMs(span.durationMs)}</small>
              </Pressable>
            </li>
          );
        })}
        {rows.length > MAX_ROWS && <li className="dd-tm-empty">{t('more', { count: rows.length - MAX_ROWS })}</li>}
      </ul>
      {picked && <Details node={picked} t={t} />}
      {logs.length > 0 && (
        <section aria-label={t('logs')}>
          <strong>{t('logs')}</strong>
          {logs.map((log, index) => <p key={index} className="dd-tm-log" data-level={log.level}>[{log.level}] {log.name}{log.error && ` · ${log.error.message}`}</p>)}
        </section>
      )}
    </div>
  );
}

function Details({ node: { span, ownMs }, t }: { node: SpanNode; t: Translate }) {
  const rows: [string, string][] = [
    [t('took'), formatMs(span.durationMs)],
    [t('own'), formatMs(ownMs)],
    [t('started'), new Date(span.at).toLocaleTimeString()],
    [t('service'), span.service],
    [t('scope'), span.scope],
    ...Object.entries(span.attributes).map(([key, value]): [string, string] => [key, String(value)]),
    ...span.events.map((event): [string, string] => [event.name, `+${formatMs(event.at - span.at)} ${Object.entries(event.attributes).map(([key, value]) => `${key}=${value}`).join(' ')}`]),
  ];
  return (
    <section className="dd-tm-details" aria-label={t('details')}>
      <strong>{span.name}</strong> <Status span={span} t={t} />
      <dl>{rows.map(([name, value], index) => <div key={index}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      {span.error && <pre role="alert">{span.error.stack ?? `${span.error.type}: ${span.error.message}`}</pre>}
    </section>
  );
}
