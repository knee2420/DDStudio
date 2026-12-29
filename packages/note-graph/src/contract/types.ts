export interface GraphNode {
  id: string;
  label: string;
  /** 색을 가를 이름. 앱이 정한다 */
  group: string;
}
export interface GraphLink {
  from: string;
  to: string;
}
export interface Graph {
  nodes: readonly GraphNode[];
  links: readonly GraphLink[];
  /** 지금 보는 문서 */
  current: string | null;
  neighbors: ReadonlyMap<string, ReadonlySet<string>>;
}
export interface Placed {
  id: string;
  x: number;
  y: number;
}
export interface GraphLayout {
  readonly places: ReadonlyMap<string, Placed>;
  /** 한 걸음 셈한다. 더 움직일 것이 없으면 false */
  step(): boolean;
  /** 잡은 점은 힘을 받지 않는다. null이면 놓는다 */
  hold(id: string, at: { x: number; y: number } | null): void;
}
