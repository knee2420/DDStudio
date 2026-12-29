import type { Graph, GraphLayout, GraphNode } from '../contract/types';
import { buildGraph } from '../core/graph';
import { createLayout } from '../core/layout';

export interface GraphColors {
  text: string;
  muted: string;
  line: string;
  accent: string;
  /** 갈래의 색. 없는 갈래는 muted */
  groups: Readonly<Record<string, string>>;
}
export interface GraphViewOptions {
  label: string;
  onOpen(id: string, event: MouseEvent): void;
  onHover?(id: string | null): void;
  /** 이름을 늘 보일지. 아니면 크게 볼 때와 올렸을 때만 */
  showLabels?: boolean;
  zoom?: number;
}
export interface GraphView {
  setGraph(graph: Graph): void;
  /** 테마가 바뀌면 다시 부른다 */
  setColors(colors: GraphColors): void;
  /** 처음 크기와 자리로 */
  reset(): void;
  /** 점이 지금 화면의 어디 있는지. 시험과 안내에 쓴다 */
  placeOf(id: string): { x: number; y: number } | null;
  dispose(): void;
}

const CLICK = 4;
const [SMALLEST, LARGEST] = [0.15, 4];
const PLAIN: GraphColors = { text: '#222', muted: '#777', line: '#ccc', accent: '#36c', groups: {} };

export function mountGraph(element: HTMLElement, { label, onOpen, onHover, showLabels = false, zoom: firstZoom = 1 }: GraphViewOptions): GraphView {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab';
  element.append(canvas);
  const context = canvas.getContext('2d')!;
  const cleanup = new AbortController();
  const { signal } = cleanup;

  let graph = buildGraph({ nodes: [], links: [] });
  let layout: GraphLayout = createLayout(graph);
  let colors = PLAIN;
  let [width, height, zoom, panX, panY] = [0, 0, firstZoom, 0, 0];
  let hovered: string | null = null;
  let frame = 0;
  let drag: { id: string | null; x: number; y: number; moved: boolean } | null = null;

  const radius = (node: GraphNode) => (node.id === graph.current ? 6.5 : 3.6 + Math.min(6, Math.sqrt(graph.neighbors.get(node.id)?.size ?? 0)));
  const toWorld = (x: number, y: number) => ({ x: (x - width / 2 - panX) / zoom, y: (y - height / 2 - panY) / zoom });
  const at = (event: { offsetX: number; offsetY: number }): string | null => {
    const point = toWorld(event.offsetX, event.offsetY);
    let best: { id: string; distance: number } | null = null;
    for (const node of graph.nodes) {
      const place = layout.places.get(node.id)!;
      const distance = Math.hypot(place.x - point.x, place.y - point.y);
      if (distance <= radius(node) + 6 / zoom && (!best || distance < best.distance)) best = { id: node.id, distance };
    }
    return best?.id ?? null;
  };

  const draw = () => {
    const scale = devicePixelRatio || 1;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    context.translate(width / 2 + panX, height / 2 + panY);
    context.scale(zoom, zoom);
    const near = hovered === null ? null : graph.neighbors.get(hovered);
    const isLit = (id: string) => hovered === null || id === hovered || near?.has(id) === true;
    for (const { from, to } of graph.links) {
      const isOn = hovered !== null && (from === hovered || to === hovered);
      const [a, b] = [layout.places.get(from)!, layout.places.get(to)!];
      context.globalAlpha = hovered === null || isOn ? 1 : 0.25;
      context.strokeStyle = isOn ? colors.accent : colors.line;
      context.lineWidth = (isOn ? 1.6 : 1) / zoom;
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
    }
    const size = Math.min(13, Math.max(9, 11 / Math.sqrt(zoom)));
    context.font = `${size}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'top';
    for (const node of graph.nodes) {
      const { x, y } = layout.places.get(node.id)!;
      const isCurrent = node.id === graph.current;
      context.globalAlpha = isLit(node.id) ? 1 : 0.25;
      context.fillStyle = isCurrent || node.id === hovered ? colors.accent : (colors.groups[node.group] ?? colors.muted);
      context.beginPath();
      context.arc(x, y, radius(node), 0, Math.PI * 2);
      context.fill();
      if (!(showLabels || zoom >= 1.3 || isCurrent || (hovered !== null && isLit(node.id)))) continue;
      context.fillStyle = isCurrent || node.id === hovered ? colors.text : colors.muted;
      context.fillText(node.label.length > 22 && node.id !== hovered ? `${node.label.slice(0, 21)}…` : node.label, x, y + radius(node) + 3);
    }
    context.globalAlpha = 1;
  };
  const tick = () => {
    frame = 0;
    const isMoving = layout.step();
    draw();
    if (isMoving) schedule();
  };
  const schedule = () => void (frame ||= requestAnimationFrame(tick));
  const resize = () => {
    [width, height] = [element.clientWidth, element.clientHeight];
    const scale = devicePixelRatio || 1;
    [canvas.width, canvas.height] = [Math.round(width * scale), Math.round(height * scale)];
    schedule();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(element);
  resize();

  const hover = (id: string | null) => {
    if (id === hovered) return;
    hovered = id;
    canvas.style.cursor = id === null ? 'grab' : 'pointer';
    onHover?.(id);
    schedule();
  };
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // 스크립트가 만든 누름에는 잡을 손가락이 없다. 잡지 않아도 끌 수 있다
    }
    drag = { id: at(event), x: event.offsetX, y: event.offsetY, moved: false };
  }, { signal });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) return hover(at(event));
    const [dx, dy] = [event.offsetX - drag.x, event.offsetY - drag.y];
    if (!drag.moved && Math.hypot(dx, dy) < CLICK) return;
    drag.moved = true;
    if (drag.id !== null) layout.hold(drag.id, toWorld(event.offsetX, event.offsetY));
    else {
      panX += dx;
      panY += dy;
      [drag.x, drag.y] = [event.offsetX, event.offsetY];
    }
    schedule();
  }, { signal });
  const release = () => {
    if (drag?.id != null) layout.hold(drag.id, null);
    drag = null;
    schedule();
  };
  canvas.addEventListener('pointerup', (event) => {
    const pressed = drag;
    release();
    if (pressed && !pressed.moved && pressed.id !== null) onOpen(pressed.id, event);
  }, { signal });
  canvas.addEventListener('pointercancel', release, { signal });
  canvas.addEventListener('pointerleave', () => !drag && hover(null), { signal });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const next = Math.min(LARGEST, Math.max(SMALLEST, zoom * Math.exp(-event.deltaY * 0.0015)));
    // 커서 아래의 자리가 그대로 있게
    const [x, y] = [event.offsetX - width / 2, event.offsetY - height / 2];
    panX = x - ((x - panX) * next) / zoom;
    panY = y - ((y - panY) * next) / zoom;
    zoom = next;
    schedule();
  }, { signal, passive: false });

  return {
    setGraph(next) {
      graph = next;
      layout = createLayout(next, layout.places);
      if (hovered !== null && !next.neighbors.has(hovered)) hover(null);
      if (drag) drag = null;
      schedule();
    },
    setColors(next) {
      colors = next;
      schedule();
    },
    reset() {
      [zoom, panX, panY] = [firstZoom, 0, 0];
      schedule();
    },
    placeOf(id) {
      const place = layout.places.get(id);
      return place ? { x: place.x * zoom + width / 2 + panX, y: place.y * zoom + height / 2 + panY } : null;
    },
    dispose() {
      cancelAnimationFrame(frame);
      cleanup.abort();
      observer.disconnect();
      canvas.remove();
    },
  };
}
