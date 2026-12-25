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

/** 이 컴퓨터의 파일에 남긴다 */
export function createFileSink({ file, maxBytes = 5 * 1024 * 1024, keep = 3, ...sink }: FileSinkOptions): Sink {
  let size: number | null = null;
  return {
    id: 'file',
    ...sink,
    async write(records) {
      const text = records.map((record) => `${JSON.stringify(record)}\n`).join('');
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
