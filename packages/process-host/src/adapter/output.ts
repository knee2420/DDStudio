import { StringDecoder } from 'node:string_decoder';
import type { OutputLine } from '../core/types';

type Stream = NodeJS.ReadableStream | null;
const DRAIN_MS = 150;

/** 하위 프로세스의 출력을 읽는다. 한글이 조각 사이에서 깨지지 않게 이어 붙인다. */
export function readOutput(stdout: Stream, stderr: Stream) {
  const handlers: ((source: OutputLine['source'], text: string) => void)[] = [];
  const read = (source: OutputLine['source'], stream: Stream) => {
    if (!stream) return Promise.resolve();
    const decoder = new StringDecoder('utf8');
    stream.on('data', (chunk: Buffer) => {
      const text = decoder.write(chunk);
      for (const handler of handlers) handler(source, text);
    });
    return new Promise<void>((resolve) => stream.once('end', resolve).once('close', resolve).once('error', () => resolve()));
  };
  const ended = Promise.all([read('stdout', stdout), read('stderr', stderr)]);
  return {
    onOutput: (handler: (typeof handlers)[number]) => void handlers.push(handler),
    /** 끝난 까닭은 마지막 출력에 있으므로 다 읽고 나서 부른다. 손자가 출력을 붙잡고 있으면 오래 기다리지 않는다 */
    drained(done: () => void) {
      let called = false;
      const once = () => {
        if (called) return;
        called = true;
        clearTimeout(timer);
        done();
      };
      const timer = setTimeout(once, DRAIN_MS);
      void ended.then(once);
    },
  };
}
