import type { Uri } from 'contracts';
import { Badge } from 'design-kit/core/display/badge';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { parentOf } from '../../../../base/common/path';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { documentName } from '../../../../editor/common/linkResolver';
import { isOutline } from '../../../../editor/common/editorRegistry';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { errorTitle } from '../../../../platform/notification/common/notification';
import { dragMarkdown } from '../../../../editor/browser/documentDrops';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { linkToDocument } from '../../../services/files/common/documentLinks';
import { IEditorService, OpenDocument } from '../../../services/editor/common/editorService';
import { ISearchIndexService, type BrokenLinks, type DocumentLinks } from '../../../services/searchIndex/common/searchIndex';

/** 색인에게 묻고, 이어진 것이 달라지면 다시 묻는다 */
function useAsked<T>(ask: (index: ISearchIndexService) => Promise<T>, key: string): { value: T | null; error: unknown } {
  const index = useService(ISearchIndexService);
  const [asked, setAsked] = useState<{ key: string; value: T | null; error: unknown }>({ key, value: null, error: null });
  useEffect(() => {
    let turn = 0;
    const run = () => {
      const mine = (turn += 1);
      ask(index).then(
        (value) => mine === turn && setAsked({ key, value, error: null }),
        (error: unknown) => mine === turn && setAsked({ key, value: null, error }),
      );
    };
    run();
    const subscription = index.onDidChangeLinks(run);
    return () => {
      turn = -1;
      subscription.dispose();
    };
    // ask는 그릴 때마다 새로 만들어진다. 무엇을 묻는지는 key가 정한다
  }, [index, key]);
  return asked.key === key ? asked : { value: null, error: null };
}

/** 보고 있는 문서를 이은 문서와, 이 문서가 이은 문서 */
export function BacklinksView() {
  const uri = useObservable(useService(IEditorService).active)?.uri ?? null;
  const { phase, done, total } = useObservable(useService(ISearchIndexService).status);
  return (
    <div className="app-links">
      {phase === 'indexing' && <p role="status">폴더를 읽는 중{total > 0 && ` ${done}/${total}`}</p>}
      {uri === null ? <p className="app-empty">문서를 열면 이어진 문서가 여기에 나옵니다</p> : <LinksOf key={uri} uri={uri} />}
      <AllBroken />
    </div>
  );
}

function LinksOf({ uri }: { uri: Uri }) {
  const { value, error } = useAsked((index) => index.linksOf(uri), uri);
  if (error) return <p className="app-empty">{errorTitle(error)}</p>;
  return value && <Links links={value} />;
}

function Links({ links: { from, to } }: { links: DocumentLinks }) {
  const commands = useService(ICommandService);
  // 색인이 덜 되었으면 아직 못 찾은 것이지 없는 것이 아니다
  const isReading = useObservable(useService(ISearchIndexService).status).phase === 'indexing';
  const found = [...new Set(to.flatMap((link) => link.uri ?? []))];
  const missing = [...new Set(to.filter((link) => link.uri === null).map((link) => link.target))];
  return (
    <>
      <section aria-label="이 문서를 이은 문서">
        <h4>이 문서를 이은 문서 <Badge variant="accent">{from.length}</Badge></h4>
        {from.length === 0 && <p>{isReading ? '찾는 중입니다' : '아직 없습니다'}</p>}
        {from.map(({ uri, places }) => (
          <article key={uri}>
            <OpenButton uri={uri} />
            {places.map(({ line, text, ranges, heading }) => {
              const [start, end] = ranges[0]!;
              const anchor = isOutline(uri) ? null : { kind: 'quote' as const, exact: text.slice(start, end), prefix: text.slice(Math.max(0, start - 24), start), suffix: text.slice(end, end + 24) };
              return (
                <Pressable key={line} variant="row" data-line onClick={() => commands.run(OpenDocument, { target: { uri, sourceId: null, anchor } })}>
                  {heading && <small>{heading}</small>}
                  {text.slice(0, start)}<mark>{text.slice(start, end)}</mark>{text.slice(end)}
                </Pressable>
              );
            })}
          </article>
        ))}
      </section>
      <section aria-label="이 문서가 이은 문서">
        <h4>이 문서가 이은 문서 <Badge variant="accent">{found.length}</Badge></h4>
        {found.length + missing.length === 0 && <p>아직 없습니다</p>}
        {found.map((each) => <OpenButton key={each} uri={each} />)}
        {missing.map((target) => <p key={target} data-broken>{target} <small>없는 파일</small></p>)}
      </section>
    </>
  );
}

function OpenButton({ uri }: { uri: Uri }) {
  const commands = useService(ICommandService);
  const documents = useService(IDocumentIndex);
  return (
    <Pressable variant="row" className="app-link-name" title={uri} draggable onDragStart={({ dataTransfer }) => dragMarkdown(dataTransfer, linkToDocument(documents, uri))} onClick={() => commands.run(OpenDocument, { target: { uri, sourceId: null, anchor: null } })}>
      {documentName(uri)} <small>{parentOf(uri)}</small>
    </Pressable>
  );
}

/** 작업 폴더 전체의 끊긴 링크 */
function AllBroken() {
  const { value } = useAsked<BrokenLinks>((index) => index.brokenLinks(), 'broken');
  if (!value || value.length === 0) return null;
  return (
    <Disclosure className="app-links-broken" summary={`끊긴 링크가 있는 문서 ${value.length}`}>
      {value.map(({ uri, targets }) => (
        <article key={uri}>
          <OpenButton uri={uri} />
          <p data-broken>{targets.join(', ')}</p>
        </article>
      ))}
    </Disclosure>
  );
}

/** 글 끝의 「이 문서를 이은 문서」. 아웃라인은 오른쪽 「연결」 칸에서 보고, 없으면 자리도 없다 */
export function LinksToHere({ model: { uri } }: DocumentLayerProps) {
  if (isOutline(uri)) return null;
  return <DocumentLinksToHere uri={uri} />;
}

function DocumentLinksToHere({ uri }: { uri: Uri }) {
  const { value } = useAsked((index) => index.linksOf(uri), uri);
  if (!value || value.from.length === 0) return null;
  return <section className="app-links-end" aria-label="글 끝의 이 문서를 이은 문서"><h4>이 문서를 이은 문서</h4>{value.from.map((each) => <OpenButton key={each.uri} uri={each.uri} />)}</section>;
}
