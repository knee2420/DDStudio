import { z } from 'zod';

/** 숫자, 글, 참거짓과 그 목록만 담는다. 글이나 문서의 내용은 담지 않는다 */
export const Attributes = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.array(z.number()), z.array(z.boolean())]));
export type Attributes = z.infer<typeof Attributes>;

export const ErrorInfo = z.object({ type: z.string(), message: z.string(), stack: z.string().nullable() });
export type ErrorInfo = z.infer<typeof ErrorInfo>;

const common = {
  /** 남긴 곳. 화면, 본체, agent 본체처럼 프로세스마다 다르다 */
  service: z.string(),
  /** 1970년부터의 ms. 재는 것은 시작한 때 */
  at: z.number(),
  name: z.string(),
  attributes: Attributes,
};
const place = { traceId: z.string().nullable(), spanId: z.string().nullable() };

/** 걸린 시간 하나 */
export const SpanRecord = z.object({
  kind: z.literal('span'),
  ...common,
  /** 잰 쪽. 우리 것이면 'telemetry', 라이브러리가 스스로 잰 것이면 그 이름 */
  scope: z.string(),
  traceId: z.string(),
  spanId: z.string(),
  /** 이것을 부른 것. 맨 처음이면 null */
  parentId: z.string().nullable(),
  durationMs: z.number(),
  status: z.enum(['ok', 'error', 'cancelled']),
  error: ErrorInfo.nullable(),
  events: z.array(z.object({ name: z.string(), at: z.number(), attributes: Attributes })),
});
export type SpanRecord = z.infer<typeof SpanRecord>;

export const LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type Level = (typeof LEVELS)[number];
/** 로그 한 줄. name이 그 글이다 */
export const LogRecord = z.object({ kind: z.literal('log'), ...common, ...place, level: z.enum(LEVELS), error: ErrorInfo.nullable() });
export type LogRecord = z.infer<typeof LogRecord>;

/** 한동안 잰 여러 값을 모은 것 */
export const MetricWindow = z.object({ count: z.number(), sum: z.number(), p50: z.number(), p95: z.number(), max: z.number() });
export type MetricWindow = z.infer<typeof MetricWindow>;

/** 값 하나. `at`은 일이 시작한 때이고, 남긴 때가 아니다 */
export const MetricRecord = z.object({
  kind: z.literal('metric'),
  ...common,
  /** `window`가 있으면 그 p95다 */
  value: z.number(),
  unit: z.string(),
  /** 이만큼 이어진 일이거나, 이만큼 모은 값이다. 한때의 값이면 없다 */
  durationMs: z.number().optional(),
  window: MetricWindow.optional(),
});
export type MetricRecord = z.infer<typeof MetricRecord>;

/** 사람이 어떤 기능을 썼는지 */
export const UsageRecord = z.object({ kind: z.literal('usage'), ...common });
export type UsageRecord = z.infer<typeof UsageRecord>;

export const INCIDENT_CATEGORIES = ['frame', 'loop', 'ipc', 'memory', 'render', 'storage', 'tasks', 'budget'] as const;
export type IncidentCategory = (typeof INCIDENT_CATEGORIES)[number];

/** 정한 기준을 넘은 일 하나 */
export const IncidentRecord = z.object({
  kind: z.literal('incident'),
  ...common,
  severity: z.enum(['warn', 'critical']),
  category: z.enum(INCIDENT_CATEGORIES),
  value: z.number(),
  threshold: z.number(),
  unit: z.string(),
  traceIds: z.array(z.string()),
  topContributors: z.array(z.object({ name: z.string(), value: z.number(), unit: z.string() })),
});
export type IncidentRecord = z.infer<typeof IncidentRecord>;

/** 따로 저장한 파일(프로파일, 30초 묶음)이 있다는 표시 */
export const ProfileRefRecord = z.object({
  kind: z.literal('profile'),
  ...common,
  profileKind: z.enum(['cpu', 'heap', 'trace', 'bundle']),
  /** 보관 폴더 안의 이름. 컴퓨터의 경로는 적지 않는다 */
  path: z.string(),
  durationMs: z.number(),
  bytes: z.number(),
});
export type ProfileRefRecord = z.infer<typeof ProfileRefRecord>;

/** 남기는 것 하나. 그대로 JSON이 되므로 프로세스 사이를 건너고 파일에도 남는다 */
export const TelemetryRecord = z.discriminatedUnion('kind', [SpanRecord, LogRecord, MetricRecord, UsageRecord, IncidentRecord, ProfileRefRecord]);
export type TelemetryRecord = z.infer<typeof TelemetryRecord>;
export type RecordKind = TelemetryRecord['kind'];
