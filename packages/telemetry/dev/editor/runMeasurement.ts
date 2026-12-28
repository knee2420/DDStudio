import { createMemorySink, createTelemetry, type TelemetryRecord } from '../../src/index';
import { makeDocument, type DocumentKind } from './documents';
import { openForMeasure, placeCursor } from './openForMeasure';

export interface MeasurementPlan {
  kind: DocumentKind;
  /** 문서 길이(블록 수)들 */
  sizes: readonly number[];
  /** 길이마다 문서를 여는 횟수 */
  rounds: number;
  /** 문서를 열 때마다 넣는 글자 수 */
  keys: number;
  withPanels: boolean;
}

export interface RunOptions {
  /** 편집기를 띄울 자리. 화면에 보이는 곳이어야 한다 */
  box: HTMLElement;
  signal: AbortSignal;
  onStep: (done: number, all: number) => void;
}

const rest = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 같은 일을 되풀이해 재고 남은 기록을 모두 돌려준다. 재는 동안에는 화면에 결과를 그리지 않는다. 그리면 그것까지 재어진다 */
export async function runMeasurement({ kind, sizes, rounds, keys, withPanels }: MeasurementPlan, { box, signal, onStep }: RunOptions): Promise<readonly TelemetryRecord[]> {
  const memory = createMemorySink({ limit: 100_000 });
  const telemetry = createTelemetry({ service: '편집기', sinks: [memory], userTimings: true });
  // 한 길이를 몰아서 재면 나중에 잰 것이 유리하다. 차례로 번갈아 잰다. 맨 앞의 하나는 코드를 데우는 데 쓴다
  const opens = [{ blocks: sizes[0]!, warmup: true }, ...Array.from({ length: rounds }, () => sizes.map((blocks) => ({ blocks, warmup: false }))).flat()];
  try {
    for (const [i, { blocks, warmup }] of opens.entries()) {
      signal.throwIfAborted();
      if (document.hidden) throw new Error('창이 가려져 화면을 그리지 않습니다. 창을 보이게 두고 다시 재세요');
      onStep(i, opens.length);
      const place = box.appendChild(document.createElement('div'));
      const opened = await openForMeasure(telemetry, { box: place, markdown: makeDocument(kind, blocks), withPanels, attributes: { blocks, warmup } });
      try {
        // 연 뒤에 미뤄 둔 일이 첫 글자에 섞이지 않게 한다
        await rest(200);
        placeCursor(opened.editor);
        await rest(50);
        // 문서를 열고 처음 넣는 글자는 견줄 바탕을 만드느라 한 번 더 바꾼다. 따로 둔다
        for (let key = 0; key <= keys; key++) await opened.type('가', key === 0 ? { warmup: true, first: true } : {});
        await opened.move();
      } finally {
        opened.close();
        place.remove();
      }
      await rest(50);
    }
    await telemetry.flush();
    return memory.getRecords();
  } finally {
    await telemetry.dispose();
  }
}
