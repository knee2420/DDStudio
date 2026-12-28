import { ndJsonStream, type Stream } from '@agentclientprotocol/sdk';
import { Readable, Writable } from 'node:stream';
import { splitCommand, startProgram } from './program';

export interface AcpProcess {
  stream: Stream;
  /** 프로그램을 끈다. 여러 번 불러도 된다 */
  close(): void;
}

/** 규약대로 말하는 프로그램을 띄운다. 뜨지 않으면 던진다 */
export async function launchAcpProcess(line: string, cwd: string): Promise<AcpProcess> {
  const [program, ...args] = splitCommand(line);
  if (!program) throw new Error('실행할 명령이 비어 있습니다');
  const { child, close } = await startProgram(program, args, cwd);
  return { stream: ndJsonStream(Writable.toWeb(child.stdin) as WritableStream<Uint8Array>, Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>), close };
}
