/** 화면이 바깥으로 나가는 문. 이것 말고는 없다 */
export interface SandboxBridge {
  send(envelope: unknown): void;
  /** 그만 받을 때 부를 함수를 돌려준다 */
  onMessage(listener: (envelope: unknown) => void): () => void;
}
export const BRIDGE_NAME = 'ddstudio';

export function getSandboxBridge(): SandboxBridge {
  const bridge = (globalThis as Record<string, unknown>)[BRIDGE_NAME];
  if (!bridge) throw new Error('앱 밖에서는 열 수 없습니다 (preload가 없음)');
  return bridge as SandboxBridge;
}
