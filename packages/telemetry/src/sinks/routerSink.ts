import type { TelemetryRecord } from '../contract/records';
import type { Sink } from '../contract/sink';

export interface RouterSinkOptions<P extends string = string> extends Partial<Omit<Sink, 'write' | 'dispose'>> {
  /** 레코드 하나가 갈 파트 이름(들). 빈 배열이면 버린다 */
  route: (record: TelemetryRecord) => P | readonly P[];
  /** 파트별 하위 sink를 처음 필요할 때 생성한다 */
  create: (part: P) => Sink;
}

/**
 * 레코드를 O(1)로 해당 파트에만 분기하는 단일 라우터 Sink.
 * 상위 process(마스킹·스탬프)를 파트마다 반복하지 않고 단 1회만 실행한 뒤
 * 실제로 기록이 발생한 파트의 하위 sink에만 배치를 전달한다.
 */
export function createRouterSink<P extends string>({ id = 'router', route, create, ...sink }: RouterSinkOptions<P>): Sink {
  const children = new Map<P, Sink>();

  const childOf = (part: P): Sink => {
    let found = children.get(part);
    if (!found) {
      found = create(part);
      children.set(part, found);
    }
    return found;
  };

  return {
    id,
    ...sink,
    async write(records) {
      const grouped = new Map<P, TelemetryRecord[]>();
      for (const record of records) {
        const targets = route(record);
        const parts = Array.isArray(targets) ? targets : [targets as P];
        for (const part of parts) {
          let list = grouped.get(part);
          if (!list) {
            list = [];
            grouped.set(part, list);
          }
          list.push(record);
        }
      }
      await Promise.all(
        [...grouped.entries()].map(([part, batch]) => childOf(part).write(batch)),
      );
    },
    async dispose() {
      const all = [...children.values()];
      children.clear();
      await Promise.allSettled(all.map((child) => child.dispose?.()));
    },
  };
}
