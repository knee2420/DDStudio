import type { AgentUiEvent } from 'agent-ui';

/** 넣은 차례대로 나온다. 닫으면 끝난다 */
export class EventQueue implements AsyncIterable<AgentUiEvent> {
  private readonly waiting: AgentUiEvent[] = [];
  private closed = false;
  private wake: () => void = () => undefined;
  push(event: AgentUiEvent): void {
    this.waiting.push(event);
    this.wake();
  }
  close(): void {
    this.closed = true;
    this.wake();
  }
  async *[Symbol.asyncIterator](): AsyncGenerator<AgentUiEvent> {
    for (;;) {
      const event = this.waiting.shift();
      if (event) yield event;
      else if (this.closed) return;
      else await new Promise<void>((resolve) => (this.wake = resolve));
    }
  }
}
