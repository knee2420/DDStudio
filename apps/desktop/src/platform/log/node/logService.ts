import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ILogService } from '../common/log';

const MAX_BYTES = 2 * 1024 * 1024;

const detail = (error: unknown): string => {
  if (!(error instanceof Error)) return error === undefined ? '' : ` ${String(error)}`;
  return ` ${error.stack ?? error.message}${error.cause === undefined ? '' : `\n  까닭:${detail(error.cause)}`}`;
};

/** 파일에 적는다. 커지면 앞의 것 하나만 남기고 새로 적는다 */
export class FileLogService implements ILogService {
  constructor(private readonly file: string) {
    mkdirSync(dirname(file), { recursive: true });
  }
  info(message: string): void {
    this.write('정보', message);
  }
  warn(message: string, error?: unknown): void {
    this.write('주의', message + detail(error));
  }
  error(message: string, error?: unknown): void {
    this.write('오류', message + detail(error));
    console.error(message, error ?? '');
  }

  private write(level: string, message: string): void {
    try {
      if ((statSync(this.file, { throwIfNoEntry: false })?.size ?? 0) > MAX_BYTES) renameSync(this.file, `${this.file}.1`);
      appendFileSync(this.file, `${new Date().toISOString()} [${level}] ${message}\n`);
    } catch (error) {
      // 기록하지 못했다고 앱이 멈추면 안 된다
      console.error('로그를 적지 못했습니다', error);
    }
  }
}
