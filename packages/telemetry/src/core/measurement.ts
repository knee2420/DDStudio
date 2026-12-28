import { SpanStatusCode, trace, type Context, type ContextManager, type Span, type TextMapPropagator, type Tracer } from '@opentelemetry/api';
import { ROOT_CONTEXT, defaultTextMapGetter, defaultTextMapSetter } from '@opentelemetry/api';
import type { Attributes } from '../contract/records';
import { CANCELLED, cleanAttributes } from './spans';
import { describeError } from './errors';

/** 다른 프로세스로 넘기는 이음표. JSON에 그대로 담긴다 */
export type Carrier = Record<string, string>;
type Given = Readonly<Record<string, unknown>>;

export interface MeasureOptions {
  /** 비어 있는 값(undefined, null)은 남기지 않는다 */
  attributes?: Given;
  /** 이것의 안에 둔다. 비우면 지금 재고 있는 것의 안, null이면 새로 시작한다 */
  parent?: Measurement | Carrier | null;
  /** 이미 시작한 일이면 그때. 1970년부터의 ms. 재는 도구보다 먼저 켜진 앱의 시작을 잴 때 쓴다. 비우면 지금 */
  at?: number;
}

/** 재는 방법. `Telemetry`와 재고 있는 것(`Measurement`)이 똑같이 갖는다. 후자는 늘 자기 안에 둔다 */
export interface Measures {
  /** 하는 일을 감싸 잰다. 돌려주는 값과 실패는 그대로다. 바로 끝나는 일도, 기다리는 일도 된다 */
  measure<T>(name: string, work: (measurement: Measurement) => T): T;
  measure<T>(name: string, options: MeasureOptions, work: (measurement: Measurement) => T): T;
  /** 조각이 이어서 오는 일을 잰다. 첫 조각이 온 때도 남긴다 */
  measureStream<T>(name: string, options: MeasureOptions, source: (measurement: Measurement) => AsyncIterable<T>): AsyncGenerator<T, void>;
  /** 시작과 끝이 떨어져 있을 때 쓴다. `end`나 `fail`을 꼭 부른다 */
  start(name: string, options?: MeasureOptions): Measurement;
}

/** 재고 있는 것 하나 */
export interface Measurement extends Measures {
  readonly traceId: string;
  readonly spanId: string;
  set(attributes: Given): void;
  /** 도중에 있었던 일 */
  event(name: string, attributes?: Given): void;
  /** 다른 프로세스에서 `parent`로 넘기면 이어진다 */
  carrier(): Carrier;
  end(): void;
  /** 실패로 끝낸다. 그만둔 것이면 실패로 세지 않는다 */
  fail(error: unknown): void;
}

export interface Meter {
  tracer: Tracer;
  contexts: ContextManager;
  propagator: TextMapPropagator;
  isCancelled: (error: unknown) => boolean;
}

/** 어느 자리(context)에서 재는지를 정해 재는 방법을 만든다 */
export function createMeasures(meter: Meter, here: () => Context): Measures {
  const start = (name: string, { attributes, parent, at }: MeasureOptions = {}): LiveMeasurement => {
    const place = parent === undefined ? here() : parent === null ? ROOT_CONTEXT : isMeasurement(parent) ? parent.context : meter.propagator.extract(ROOT_CONTEXT, parent, defaultTextMapGetter);
    const span = meter.tracer.startSpan(name, { attributes: cleanAttributes(attributes), ...(at !== undefined && { startTime: at }) }, place);
    return new LiveMeasurement(meter, span, trace.setSpan(place, span));
  };
  return {
    start,
    measure<T>(name: string, second: MeasureOptions | ((measurement: Measurement) => T), third?: (measurement: Measurement) => T): T {
      const [options, work] = typeof second === 'function' ? [{}, second] : [second, third!];
      const measurement = start(name, options);
      const failed = (error: unknown): never => {
        measurement.fail(error);
        throw error;
      };
      try {
        const result = meter.contexts.with(measurement.context, () => work(measurement));
        if (isPromise(result)) {
          return result.then((value) => {
            measurement.end();
            return value;
          }, failed) as T;
        }
        measurement.end();
        return result;
      } catch (error) {
        return failed(error);
      }
    },
    async *measureStream<T>(name: string, options: MeasureOptions, source: (measurement: Measurement) => AsyncIterable<T>) {
      const measurement = start(name, options);
      const within = <R>(work: () => R) => meter.contexts.with(measurement.context, work);
      let iterator: AsyncIterator<T> | undefined;
      let count = 0;
      let isOver = false;
      try {
        iterator = within(() => source(measurement)[Symbol.asyncIterator]());
        for (;;) {
          const next = await within(() => iterator!.next());
          if (next.done) break;
          if (count === 0) measurement.event('first item');
          count += 1;
          yield next.value;
        }
        isOver = true;
      } catch (error) {
        isOver = true;
        measurement.fail(error);
        throw error;
      } finally {
        // 받는 쪽이 도중에 그만두었다
        if (!isOver) {
          measurement.set({ [CANCELLED]: true });
          await within(() => iterator?.return?.());
        }
        measurement.set({ 'stream.items': count });
        measurement.end();
      }
    },
  };
}

const isPromise = (value: unknown): value is Promise<unknown> => typeof (value as { then?: unknown } | null)?.then === 'function';
const isMeasurement = (value: Measurement | Carrier): value is LiveMeasurement => value instanceof LiveMeasurement;

class LiveMeasurement implements Measurement {
  readonly traceId: string;
  readonly spanId: string;
  readonly measure: Measures['measure'];
  readonly measureStream: Measures['measureStream'];
  readonly start: Measures['start'];
  private ended = false;

  constructor(
    private readonly meter: Meter,
    private readonly span: Span,
    readonly context: Context,
  ) {
    ({ traceId: this.traceId, spanId: this.spanId } = span.spanContext());
    ({ measure: this.measure, measureStream: this.measureStream, start: this.start } = createMeasures(meter, () => context));
  }

  set(attributes: Given): void {
    if (!this.ended) this.span.setAttributes(cleanAttributes(attributes));
  }
  event(name: string, attributes?: Given): void {
    if (!this.ended) this.span.addEvent(name, cleanAttributes(attributes));
  }
  carrier(): Carrier {
    const carrier: Carrier = {};
    this.meter.propagator.inject(this.context, carrier, defaultTextMapSetter);
    return carrier;
  }
  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.span.end();
  }
  fail(error: unknown): void {
    if (this.ended) return;
    if (this.meter.isCancelled(error)) this.set({ [CANCELLED]: true });
    else {
      const { type, message, stack } = describeError(error);
      this.span.addEvent('exception', { 'exception.type': type, 'exception.message': message, ...(stack !== null && { 'exception.stacktrace': stack }) } satisfies Attributes);
      this.span.setStatus({ code: SpanStatusCode.ERROR, message });
    }
    this.end();
  }
}
