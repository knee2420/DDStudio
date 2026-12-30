import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import type { NotesHost } from '../contract/host';
import type { NoteMaterial, SectionNote } from '../contract/note';

const HostContext = createContext<NotesHost | null>(null);
export const NotesProvider = <A,>({ host, children }: { host: NotesHost<A>; children: ReactNode }) => <HostContext value={host}>{children}</HostContext>;
export function useHost(): NotesHost {
  const host = use(HostContext);
  if (!host) throw new Error('NotesProvider 안에서 쓰세요');
  return host;
}
export function useNoteActions({ noteId }: Pick<SectionNote, 'noteId'>) {
  const host = useHost();
  const run = (work: Promise<unknown>, done?: string) => void work.then(() => done && host.notify(done), (error: unknown) => host.fail(error));
  return {
    run,
    generate: () => run(host.generate(noteId)),
    resolve: () => run(host.resolve(noteId, true), '메모를 완료 처리했습니다. 완료 히스토리에서 다시 열 수 있어요.'),
  };
}
export function useFoundSources(note: SectionNote, placeId: string | null, query: string): readonly NoteMaterial[] {
  const host = useHost();
  const [found, setFound] = useState<readonly NoteMaterial[]>([]);
  // 다시 그릴 때마다 찾지 않도록, 묻는 말이 바뀔 때만 부른다
  useEffect(() => {
    let left = false;
    if (placeId === null) setFound([]);
    else host.find(note, placeId, query).then((next) => !left && setFound(next), () => undefined);
    return () => { left = true; };
  }, [note.noteId, placeId, query]);
  return found;
}
