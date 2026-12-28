import { appendFile, mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { TelemetryRecord } from '../contract/records';
import type { Sink } from '../contract/sink';

export interface FileSinkOptions extends Partial<Omit<Sink, 'write' | 'dispose'>> {
  /** 한 줄에 하나씩 JSON으로 적는다 (.jsonl) */
  file: string;
  /** 이보다 커지면 새로 적는다. 기본 5MB */
  maxBytes?: number;
  /** 남겨 둘 옛 파일의 개수. 기본 3 */
  keep?: number;
}

const older = (file: string, index: number) => (index === 0 ? file : `${file}.${index}`);
const sizeOf = async (file: string) => (await stat(file).catch(() => null))?.size ?? 0;

const two = (value: number) => String(value).padStart(2, '0');
/** 이 컴퓨터의 시간. 예: 2026-12-25 19:13:48.485 +09:00 */
function readableTime(at: number): string {
  const date = new Date(at);
  const offset = -date.getTimezoneOffset();
  const zone = `${offset < 0 ? '-' : '+'}${two(Math.floor(Math.abs(offset) / 60))}:${two(Math.abs(offset) % 60)}`;
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}.${String(date.getMilliseconds()).padStart(3, '0')} ${zone}`;
}

/** 이 컴퓨터의 파일에 남긴다. 파일을 직접 여는 사람을 위해 줄 맨 앞에 시각(`time`)을 적는다. 셈은 `at`으로 한다 */
export function createFileSink({ file, maxBytes = 5 * 1024 * 1024, keep = 3, ...sink }: FileSinkOptions): Sink {
  let size: number | null = null;
  return {
    id: 'file',
    ...sink,
    async write(records) {
      const text = records.map((record) => `${JSON.stringify({ time: readableTime(record.at), ...record })}\n`).join('');
      if (size === null) {
        await mkdir(dirname(file), { recursive: true });
        size = await sizeOf(file);
      }
      const bytes = Buffer.byteLength(text);
      if (size > 0 && size + bytes > maxBytes) {
        await rm(older(file, keep), { force: true });
        for (let index = keep - 1; index >= 0; index -= 1) if (await sizeOf(older(file, index))) await rename(older(file, index), older(file, index + 1));
        size = 0;
      }
      await appendFile(file, text);
      size += bytes;
    },
  };
}

/** 파일에 남긴 것을 오래된 것부터 읽는다. 쓰다가 꺼져 깨진 줄은 건너뛴다 */
export async function readRecords(file: string, { keep = 3 }: { keep?: number } = {}): Promise<TelemetryRecord[]> {
  const texts = await Promise.all(Array.from({ length: keep + 1 }, (_, index) => readFile(older(file, keep - index), 'utf8').catch(() => '')));
  return texts.flatMap((text) => text.split('\n')).flatMap((line) => {
    if (!line) return [];
    try {
      const parsed = TelemetryRecord.safeParse(JSON.parse(line));
      return parsed.success ? [parsed.data] : [];
    } catch {
      return [];
    }
  });
}
