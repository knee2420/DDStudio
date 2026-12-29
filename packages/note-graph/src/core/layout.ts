import type { Graph, GraphLayout, Placed } from '../contract/types';

const REPULSION = 1500;
const SPRING = 0.035;
const LENGTH = 66;
const CENTER = 0.012;
const DAMPING = 0.82;
const COOLING = 0.985;
const STILL = 0.008;
/** 이보다 멀면 밀지 않는다. 칸의 크기이기도 하다 */
const REACH = 160;
/** 튀어 나가지 않게 */
const FASTEST = 40;
/** 황금각. 차례로 돌리면 고르게 흩어진다 */
const TURN = 2.399963;

interface Body extends Placed {
  vx: number;
  vy: number;
}

/** 처음 자리. 이어진 것끼리 부챗살로 펼쳐 선이 덜 꼬이게 하고, 떨어진 무리는 해바라기 씨처럼 흩는다 */
function scatter({ nodes, neighbors, current }: Graph): Map<string, { x: number; y: number }> {
  const places = new Map<string, { x: number; y: number }>();
  const degree = (id: string) => neighbors.get(id)?.size ?? 0;
  const roots = nodes.map(({ id }) => id).sort((a, b) => Number(b === current) - Number(a === current) || degree(b) - degree(a));
  let placed = 0;
  for (const root of roots) {
    if (places.has(root)) continue;
    const radius = placed === 0 ? 0 : LENGTH * 0.8 * Math.sqrt(placed + 1);
    places.set(root, { x: Math.cos(placed * TURN) * radius, y: Math.sin(placed * TURN) * radius });
    let edge = [{ id: root, from: 0, to: Math.PI * 2 }];
    placed += 1;
    while (edge.length > 0) {
      edge = edge.flatMap(({ id, from, to }) => {
        const own = [...(neighbors.get(id) ?? [])].filter((other) => !places.has(other));
        const { x, y } = places.get(id)!;
        return own.map((other, index) => {
          const width = (to - from) / own.length;
          const angle = from + width * (index + 0.5);
          places.set(other, { x: x + Math.cos(angle) * LENGTH, y: y + Math.sin(angle) * LENGTH });
          placed += 1;
          return { id: other, from: from + width * index, to: from + width * (index + 1) };
        });
      });
    }
  }
  return places;
}

/** before를 주면 있던 점은 그 자리에서 이어 간다 */
export function createLayout(graph: Graph, before?: ReadonlyMap<string, Placed>): GraphLayout {
  const bodies = new Map<string, Body>();
  const start = scatter(graph);
  graph.nodes.forEach(({ id }, index) => {
    const kept = before?.get(id);
    const near = [...(graph.neighbors.get(id) ?? [])].map((other) => before?.get(other)).find((place) => place !== undefined);
    const angle = index * TURN;
    const at = kept ?? (near ? { x: near.x + Math.cos(angle) * 40, y: near.y + Math.sin(angle) * 40 } : start.get(id)!);
    bodies.set(id, { id, x: at.x, y: at.y, vx: 0, vy: 0 });
  });
  const list = [...bodies.values()];
  const links = graph.links.map(({ from, to }) => [bodies.get(from)!, bodies.get(to)!] as const);
  // 점이 많은데 세게 당기면 한 덩어리로 뭉쳐 읽을 수도 없고 셈도 느리다
  const center = CENTER / (1 + list.length / 150);
  const held = new Set<string>();
  let heat = list.length < 2 ? 0 : 1;

  const push = (a: Body, b: Body) => {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let squared = dx * dx + dy * dy;
    if (squared > REACH * REACH) return;
    if (squared < 1) {
      // 겹친 둘은 번호로 정한 쪽으로 가른다. 아무렇게나 가르면 볼 때마다 달라진다
      dx = a.id < b.id ? 1 : -1;
      dy = 0.5;
      squared = 1.25;
    }
    const force = (REPULSION / squared / Math.sqrt(squared)) * heat;
    a.vx -= dx * force;
    a.vy -= dy * force;
    b.vx += dx * force;
    b.vy += dy * force;
  };
  const repel = () => {
    const cells = new Map<string, Body[]>();
    const cell = (value: number) => Math.floor(value / REACH);
    for (const body of list) {
      const key = `${cell(body.x)},${cell(body.y)}`;
      const own = cells.get(key);
      if (own) own.push(body);
      else cells.set(key, [body]);
    }
    for (const [key, own] of cells) {
      const [x, y] = key.split(',').map(Number) as [number, number];
      own.forEach((a, index) => {
        for (let at = index + 1; at < own.length; at += 1) push(a, own[at]!);
      });
      // 이웃한 여덟 칸 가운데 넷만 보면 짝마다 한 번이다
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]] as const) for (const b of cells.get(`${x + dx},${y + dy}`) ?? []) for (const a of own) push(a, b);
    }
  };

  return {
    places: bodies,
    step() {
      if (heat <= STILL && held.size === 0) return false;
      const warm = held.size > 0 ? (heat = Math.max(heat, 0.3)) : heat;
      repel();
      for (const [a, b] of links) {
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const length = Math.hypot(dx, dy) || 1;
        const force = ((length - LENGTH) / length) * SPRING * warm;
        a.vx += dx * force;
        a.vy += dy * force;
        b.vx -= dx * force;
        b.vy -= dy * force;
      }
      for (const body of list) {
        if (held.has(body.id)) {
          body.vx = body.vy = 0;
          continue;
        }
        const pull = (body.id === graph.current ? center * 4 : center) * warm;
        body.vx = Math.max(-FASTEST, Math.min(FASTEST, (body.vx - body.x * pull) * DAMPING));
        body.vy = Math.max(-FASTEST, Math.min(FASTEST, (body.vy - body.y * pull) * DAMPING));
        body.x += body.vx;
        body.y += body.vy;
      }
      heat *= COOLING;
      return true;
    },
    hold(id, at) {
      const body = bodies.get(id);
      if (!body) return;
      if (at) {
        held.add(id);
        body.x = at.x;
        body.y = at.y;
      } else held.delete(id);
      heat = Math.max(heat, 0.3);
    },
  };
}
