import { useCapability } from '@embedpdf/react/runtime';
import { useCallback, useEffect, useState } from 'react';
import type { PdfCommandName, PdfCommands } from '../../contract/pdf';
import type { RendererTarget } from '../../contract/types';
import { SessionToken } from './session/plugin';

export const useSession = () => useCapability(SessionToken);

/** 읽는 명령의 결과. 문서가 바뀌면 다시 읽는다 */
export function useCommand<N extends PdfCommandName>(command: N, input: PdfCommands[N]['input'] = {} as never): PdfCommands[N]['output'] | null {
  const session = useSession();
  const [output, setOutput] = useState<PdfCommands[N]['output'] | null>(null);
  const key = JSON.stringify(input);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => session.run(command, JSON.parse(key) as PdfCommands[N]['input']).then((next) => live && setOutput(next), () => undefined);
    void read();
    // 한 번에 여러 개가 바뀌어도 한 번만 읽는다
    const stop = session.onChanged(() => {
      clearTimeout(timer);
      timer = setTimeout(read, 60);
    });
    return () => {
      live = false;
      clearTimeout(timer);
      stop();
    };
  }, [session, command, key]);
  return output;
}

/** 단추에서 명령을 부르고, 실패하면 알림 줄에 쓴다 */
export function useRun(notify: (message: string) => void) {
  const session = useSession();
  return useCallback(
    async <N extends PdfCommandName>(command: N, input: PdfCommands[N]['input']): Promise<PdfCommands[N]['output'] | null> => {
      try {
        return await session.run(command, input);
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error));
        return null;
      }
    },
    [session, notify],
  );
}
export type Run = ReturnType<typeof useRun>;
export type GoTo = (place: RendererTarget) => void;
