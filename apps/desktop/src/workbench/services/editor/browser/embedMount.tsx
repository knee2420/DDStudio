import './embeds.css';
import type { DocumentLocation } from 'editor-blocknote';
import type { Uri } from 'contracts';
import { IconButton } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { createRoot } from 'react-dom/client';
import { baseName, joinPath, parentOf } from '../../../../base/common/path';
import { findEmbed, type EmbedProps } from '../../../../editor/browser/embeds';
import { documentName } from '../../../../editor/common/linkResolver';
import { ServiceProvider, useService } from '../../../../platform/instantiation/browser/serviceContext';
import type { IInstantiationService } from '../../../../platform/instantiation/common/instantiation';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { Icon } from '../../../browser/icons';
import { IDocumentIndex } from '../../files/common/documentIndex';
import { IFileService } from '../../files/common/fileService';
import { IEditorService } from '../common/editorService';
import { IEditorHost } from './editorHostIdentifier';

export type EmbedLocation = Pick<DocumentLocation, 'target' | 'heading'> & { label?: string };

/** 글 안의 상자에 파일을 그린다. 편집기는 이 안을 모른다 */
export function mountEmbed(services: IInstantiationService, from: Uri, { target, heading, label }: EmbedLocation, element: HTMLElement): () => void {
  const telemetry = services.get(ITelemetryService);
  const startedAt = telemetry.enabled ? performance.now() : 0;
  const root = createRoot(element);
  root.render(
    <ServiceProvider services={services}>
      <EmbedBody target={target} from={from} part={heading || null} label={label || null} />
    </ServiceProvider>,
  );
  if (telemetry.enabled) telemetry.observe('features.embeds.mount', performance.now() - startedAt);
  // 편집기가 그리는 중일 수 있다
  return () => queueMicrotask(() => root.unmount());
}

function EmbedBody({ target, from, part, label }: { target: string; from: Uri; part: string | null; label: string | null }) {
  const index = useService(IDocumentIndex);
  const host = useService(IEditorHost);
  if (index.isMissing(target, from)) return <MissingFile target={target} from={from} />;
  const uri = index.resolveNow(target, from);
  return (
    <div className="app-embed" data-embed={uri}>
      <IconButton className="app-embed-open" label={`${documentName(uri)} 열기`} title="원본 열기" onClick={() => host.openLink(part ? `${target}#${part}` : target, from)}><Icon name="external" size={14} /></IconButton>
      <FileBody uri={uri} part={part} label={label} isPreview={false} />
    </div>
  );
}

/** 형식을 알면 그 모양으로, 모르면 카드로 */
export function FileBody(props: EmbedProps) {
  const Body = findEmbed(props.uri);
  return Body ? <Body {...props} /> : <FileCard uri={props.uri} />;
}

function FileCard({ uri }: { uri: Uri }) {
  const editors = useService(IEditorService);
  return (
    <Pressable className="app-embed-card" onClick={() => void editors.open({ uri, sourceId: null, anchor: null })}>
      <Icon name="file" size={16} /> <span>{baseName(uri)}</span> <small>{parentOf(uri) || '맨 위 폴더'}</small>
    </Pressable>
  );
}

function MissingFile({ target, from }: { target: string; from: Uri }) {
  const files = useService(IFileService);
  const editors = useService(IEditorService);
  const notifications = useService(INotificationService);
  const isNote = !/\.[a-z0-9]{1,5}$/i.test(target) || target.endsWith('.md');
  if (!isNote) return <p className="app-embed-missing">「{target}」 파일이 없습니다</p>;
  const create = async () => {
    const uri = joinPath(parentOf(from), target.endsWith('.md') ? target : `${target}.md`);
    await files.write(uri, '', null);
    await editors.open({ uri, sourceId: null, anchor: null });
  };
  return <Pressable className="app-embed-missing" onClick={() => void create().catch((error: unknown) => notifications.error(error))}>「{target}」 문서가 아직 없습니다. 눌러서 만듭니다</Pressable>;
}
