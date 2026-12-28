/** 바뀌면 화면에 알리는 바탕 */
export class Changing {
  private version = 0;
  private readonly listeners = new Set<() => void>();
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly getVersion = () => this.version;
  protected readonly changed = () => {
    this.version += 1;
    for (const listener of this.listeners) listener();
  };
}
