import { TaskError } from './errors';
import type { Place, SandboxRules, TaskKind } from './types';

/** 적지 않은 것은 막힌다 */
const CLOSED_RULES: SandboxRules = { read: [], write: [], network: [], env: [], memoryMb: 256, outputBytes: 1_000_000, processes: 1 };

export const sandboxRules = (kind: TaskKind, item: unknown): SandboxRules | null => (kind.sandbox ? { ...CLOSED_RULES, ...kind.sandbox(item) } : null);

export function createRegistry(resources: Record<string, number>, places: Record<string, Place>) {
  const kinds = new Map<string, TaskKind>();
  return {
    get: (name: string) => kinds.get(name),
    list: () => [...kinds.values()],
    register(kind: TaskKind) {
      const wrong = (why: string) => new Error(`${kind.name}: ${why}`);
      if (kinds.has(kind.name)) throw wrong('이미 등록된 종류입니다');
      const unknown = kind.uses.filter((name) => !Object.hasOwn(resources, name));
      if (unknown.length > 0) throw wrong(`모르는 자원입니다 (${unknown.join(', ')})`);
      if (kind.uses.length === 0) throw wrong('쓰는 자원을 하나는 적어야 한도가 걸립니다');
      if (kind.sandbox && !kind.place) throw wrong('격리해 돌릴 place를 적어야 합니다');
      // 파일을 고치거나 메일을 보내는 코드일 수 있다. 저절로 두 번 돌면 안 된다
      if (kind.sandbox && (kind.retry || kind.afterRestart === 'continue')) throw wrong('격리해 돌리는 코드는 저절로 다시 하지 않습니다');
      kinds.set(kind.name, kind);
      return () => void (kinds.get(kind.name) === kind && kinds.delete(kind.name));
    },
    /** 돌릴 곳을 찾는다. 격리가 필요한데 없으면 다른 곳에서 대신 돌리지 않는다 */
    placeOf(kind: TaskKind): Place | null {
      if (!kind.place) return null;
      const place = Object.hasOwn(places, kind.place) ? places[kind.place] : undefined;
      if (kind.sandbox && !place?.isolated) throw new TaskError('not_isolated', `${kind.label}: 격리해서 돌릴 곳이 없어 맡지 않습니다`);
      if (!place) throw new TaskError('no_place', `${kind.label}: 돌릴 곳(${kind.place})이 준비되지 않았습니다`);
      return place;
    },
  };
}
