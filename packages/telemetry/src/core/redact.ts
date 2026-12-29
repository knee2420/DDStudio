import type { Attributes, TelemetryRecord } from '../contract/records';
import type { Processor } from '../contract/sink';

const HIDDEN = '<가림>';
/** 이름의 마지막 낱말. gen_ai.usage.input_tokens의 tokens는 여기에 없다 */
const SECRET_WORDS = new Set(['password', 'passwd', 'secret', 'token', 'apikey', 'authorization', 'cookie', 'credential', 'credentials']);
/** 에이전트와 주고받은 글. 이름은 OpenTelemetry GenAI와 ADK가 쓰는 것 */
const CONTENT = /^(gen_ai\.(input|output)\.messages|gen_ai\.system_instructions|gen_ai\.tool\.(call\.(arguments|result)|definitions|description|message)|gen_ai\.(agent|skill)\.description|gcp\.vertex\.agent\.(data|llm_request|llm_response|tool_call_args|tool_response))$/;

/** 가리는 쪽으로 넉넉하게 잡는다. 경로 뒤의 말이 함께 가려질 수 있다 */
const PATTERNS: [RegExp, string][] = [
  [/(?:https?|wss?):\/\/[^\s"'<>]+/g, '<주소>'],
  [/(?:(?<![A-Za-z])[A-Za-z]:[\\/]|\\\\)[^"<>|*?\n\r:]*/g, '<경로>'],
  [/(?<![\w.])\/(?:Users|home|root|var|tmp|private|mnt|media|Volumes|opt)\/[^"\n\r:]*/g, '<경로>'],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<메일>'],
  [/\b(?:sk|pk|rk)-[\w-]{12,}|\bAIza[\w-]{20,}|\bgh[pousr]_\w{20,}|\bBearer\s+\S+|\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<열쇠>'],
];

export interface RedactOptions {
  /** 이 이름의 값만 남긴다. 밖으로 보내는 곳에는 꼭 적는다 */
  allow?: readonly string[];
  /** 로그와 오류의 글. 'drop'이면 종류만 남긴다. 글에는 문서 이름이 섞일 수 있다. 기본 'mask' */
  messages?: 'mask' | 'drop';
}

export const maskText = (text: string): string => PATTERNS.reduce((masked, [pattern, to]) => masked.replace(pattern, to), text);

const isSecret = (key: string): boolean => {
  const words = key.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[._\-\s]+/);
  return SECRET_WORDS.has(words.at(-1)!) || words.slice(-2).join('') === 'apikey';
};

/** 경로, 메일, 열쇠와 에이전트와 나눈 글을 가린다 */
export function redact({ allow, messages = 'mask' }: RedactOptions = {}): Processor {
  const allowed = allow && new Set(allow);
  const mask = (value: Attributes[string]): Attributes[string] => (typeof value === 'string' ? maskText(value) : Array.isArray(value) ? (value as unknown[]).map((item) => (typeof item === 'string' ? maskText(item) : item)) as Attributes[string] : value);
  const attributesOf = (given: Attributes): Attributes =>
    Object.fromEntries(Object.entries(given).flatMap(([key, value]) => (allowed && !allowed.has(key) ? [] : [[key, isSecret(key) || CONTENT.test(key) ? HIDDEN : mask(value)]])));
  const text = (given: string) => (messages === 'drop' ? HIDDEN : maskText(given));

  return (record): TelemetryRecord => {
    const attributes = attributesOf(record.attributes);
    if (record.kind === 'metric' || record.kind === 'usage') return { ...record, attributes };
    if (record.kind === 'incident') {
      return { ...record, name: text(record.name), attributes, topContributors: record.topContributors.map((item) => ({ ...item, name: maskText(item.name) })) };
    }
    if (record.kind === 'profile') {
      return { ...record, name: maskText(record.name), attributes, path: maskText(record.path) };
    }
    const error = record.error && { type: record.error.type, message: text(record.error.message), stack: messages === 'drop' || record.error.stack === null ? null : maskText(record.error.stack) };
    if (record.kind === 'log') return { ...record, name: text(record.name), attributes, error };
    return { ...record, name: maskText(record.name), attributes, error, events: record.events.map((event) => ({ ...event, name: maskText(event.name), attributes: attributesOf(event.attributes) })) };
  };
}
