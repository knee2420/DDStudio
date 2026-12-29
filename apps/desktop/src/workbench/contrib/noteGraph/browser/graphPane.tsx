import type { Uri } from 'contracts';
import { buildGraph, mountGraph, type GraphColors, type GraphView } from 'note-graph';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { ThemeSetting } from '../../../browser/actions/layoutActions';
import { OpenDocument } from '../../../services/editor/common/editorService';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { ISearchIndexService } from '../../../services/searchIndex/common/searchIndex';

const nameOf = (uri: Uri) => (uri.split('/').at(-1) ?? uri).replace(/\.md$/i, '');
const groupOf = (uri: Uri) => (/\.outline$/i.test(uri) ? 'outline' : /\.md$/i.test(uri) ? 'document' : 'file');

/** 작업 폴더의 파일과 링크. 링크가 달라지면 다시 받는다 */
function useVault() {
  const index = useService(ISearchIndexService);
  const files = useService(IDocumentIndex);
  const notifications = useService(INotificationService);
  const telemetry = useService(ITelemetryService);
  const [vault, setVault] = useState<{ uris: readonly Uri[]; links: readonly { from: Uri; to: Uri }[] } | null>(null);
  useEffect(() => {
    let turn = 0;
    const load = () => {
      const mine = (turn += 1);
      telemetry
        .measure('features.noteGraph.load', () => Promise.all([files.all(), index.allLinks()]))
        .then(([uris, links]) => mine === turn && setVault({ uris, links }), (error: unknown) => mine === turn && notifications.error(error));
    };
    load();
    const subscription = index.onDidChangeLinks(load);
    return () => { turn = -1; subscription.dispose(); };
  }, [index, files, notifications, telemetry]);
  return vault;
}
function readColors(): GraphColors {
  const style = getComputedStyle(document.documentElement);
  const color = (name: string) => style.getPropertyValue(name).trim();
  return { text: color('--dd-text'), muted: color('--dd-muted'), line: color('--dd-border-strong'), accent: color('--dd-accent'), groups: { document: color('--dd-info'), outline: color('--dd-success'), file: color('--dd-warning') } };
}

/** depth가 null이면 작업 폴더 전체 */
export function GraphPane({ current, depth, zoom = 1, resetCount = 0 }: { current: Uri | null; depth: number | null; zoom?: number; resetCount?: number }) {
  const commands = useService(ICommandService);
  const telemetry = useService(ITelemetryService);
  const theme = useObservable(useService(ISettingsService).observe(ThemeSetting));
  const vault = useVault();
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<GraphView | null>(null);
  const graph = useMemo(() => {
    if (!vault) return null;
    return telemetry.measure('features.noteGraph.build', { attributes: { uris: vault.uris.length, links: vault.links.length, depth: depth ?? -1 } }, () => {
      const linked = new Set(vault.links.flatMap(({ from, to }) => [from, to]));
      // 이어지지 않은 그림과 PDF까지 그리면 문서가 묻힌다
      const nodes = vault.uris.filter((uri) => /\.(md|outline)$/i.test(uri) || linked.has(uri)).map((uri) => ({ id: uri, label: nameOf(uri), group: groupOf(uri) }));
      return buildGraph({ nodes, links: vault.links, current, depth });
    });
  }, [vault, current, depth, telemetry]);
  useEffect(() => {
    const mounted = mountGraph(box.current!, { label: '문서가 이어진 모양', zoom, onOpen: (uri, event) => commands.run(OpenDocument, { target: { uri, sourceId: null, anchor: null }, beside: event.ctrlKey || event.metaKey }) });
    view.current = mounted;
    return () => mounted.dispose();
  }, [commands, zoom]);
  useEffect(() => view.current?.setColors(readColors()), [theme, zoom]);
  useEffect(() => { if (graph) view.current?.setGraph(graph); }, [graph, zoom]);
  useEffect(() => { if (resetCount > 0) view.current?.reset(); }, [resetCount]);
  return <div ref={box} className="app-graph" data-nodes={graph?.nodes.length} data-links={vault?.links.length} />;
}
