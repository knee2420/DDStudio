export interface TabMeta {
  panelId: string;
  panelType: string;
  title: string;
  resourceId?: string;
  dirty?: boolean;
  pinned?: boolean;
  preview?: boolean;
  params?: Record<string, unknown>;
}

export interface ClosedTabEntry {
  panelId: string;
  panelType: string;
  title: string;
  resourceId?: string;
  params?: Record<string, unknown>;
  groupId?: string;
  closedAt: number;
}

export class ClosedTabsHistory {
  private readonly maxEntries: number;
  private entries: ClosedTabEntry[] = [];

  constructor(maxEntries = 20) {
    this.maxEntries = maxEntries;
  }

  push(entry: ClosedTabEntry): void {
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
  }

  pop(): ClosedTabEntry | undefined {
    return this.entries.pop();
  }

  peek(): ClosedTabEntry | undefined {
    return this.entries[this.entries.length - 1];
  }

  list(): readonly ClosedTabEntry[] {
    return [...this.entries].reverse();
  }

  clear(): void {
    this.entries = [];
  }

  get size(): number {
    return this.entries.length;
  }
}

export function findTabByResource(tabs: readonly TabMeta[], resourceId: string): TabMeta | undefined {
  return tabs.find((t) => t.resourceId === resourceId);
}
