import type { Uri } from 'contracts';
import { useLayoutEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { listen } from '../../../../base/browser/dom';
import { Disposable, toDisposable } from '../../../../base/common/lifecycle';
import { documentName } from '../../../../editor/common/linkResolver';
import { ServiceProvider } from '../../../../platform/instantiation/browser/serviceContext';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation';
import { FileBody } from '../../../services/editor/browser/embedMount';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';

const LINKS = '.dd-wikilink, .dd-outline-link[data-kind="wikilink"], .app-explorer [data-tree-id]';
const WAIT_MS = 350;
const GAP = 6;

interface Shown {
  uri: Uri;
  part: string | null;
  box: DOMRect;
}

/** 링크나 파일 목록에 올리면 그 문서를 미리 보인다. 고치는 중에는 Ctrl을 누르고 올린다 */
class LinkPreview extends Disposable {
  private readonly element = document.createElement('div');
  private readonly root: Root;
  private readonly timers = { show: 0, hide: 0 };
  private over: HTMLElement | null = null;

  constructor(
    private readonly services: IInstantiationService,
    private readonly index: IDocumentIndex,
    private readonly editors: IEditorService,
  ) {
    super();
    document.body.append(this.element);
    this.root = createRoot(this.element);
    this.register(toDisposable(() => (this.root.unmount(), this.element.remove())));
    this.register(listen(document.body, 'mouseover', (event) => this.move(event)));
    this.register(listen(window, 'keydown', (event) => (event.key === 'Control' && this.over ? this.wait(this.over) : event.key === 'Escape' && this.hide())));
    this.register(listen(document.body, 'mousedown', (event) => !this.element.contains(event.target as Node) && this.hide(), { capture: true }));
  }

  private move(event: MouseEvent): void {
    const element = event.target as HTMLElement;
    if (this.element.contains(element)) return clearTimeout(this.timers.hide);
    const link = element.closest<HTMLElement>(LINKS);
    if (link === this.over) return;
    this.over = link;
    clearTimeout(this.timers.show);
    clearTimeout(this.timers.hide);
    this.timers.hide = window.setTimeout(() => this.hide(), WAIT_MS);
    if (link && (event.ctrlKey || link.closest('.ProseMirror')?.getAttribute('contenteditable') === 'false')) this.wait(link);
  }
  private wait(link: HTMLElement): void {
    clearTimeout(this.timers.hide);
    this.timers.show = window.setTimeout(() => {
      const shown = this.read(link);
      if (shown) this.show(shown);
      else this.hide();
    }, WAIT_MS);
  }
  private read(link: HTMLElement): Shown | null {
    const box = link.getBoundingClientRect();
    const id = link.dataset['treeId'];
    if (id !== undefined) return link.getAttribute('aria-expanded') === null && link.querySelector('[aria-expanded]') === null ? { uri: id, part: null, box } : null;
    const from = this.editors.active.get()?.uri ?? null;
    const [target = '', heading] = link.dataset['target'] !== undefined || link.dataset['heading'] !== undefined ? [link.dataset['target'] ?? '', link.dataset['heading']] : (link.title.split(/#(.*)/s) as [string, string?]);
    if (target === '') return from === null ? null : { uri: from, part: heading ?? null, box };
    return this.index.isMissing(target, from) ? null : { uri: this.index.resolveNow(target, from), part: heading ?? null, box };
  }
  private show(shown: Shown): void {
    this.root.render(
      <ServiceProvider services={this.services}>
        <Popup key={`${shown.uri}#${shown.part}`} {...shown} />
      </ServiceProvider>,
    );
  }
  private hide(): void {
    clearTimeout(this.timers.show);
    this.root.render(null);
  }
}

function Popup({ uri, part, box }: Shown) {
  const own = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(box.bottom + GAP);
  useLayoutEffect(() => {
    const { height } = own.current!.getBoundingClientRect();
    // 아래에 자리가 없으면 위에
    if (box.bottom + GAP + Math.max(height, 160) > innerHeight) setTop(Math.max(GAP, box.top - GAP - Math.max(height, 340)));
  }, [box]);
  return (
    <div ref={own} className="app-link-preview" role="tooltip" style={{ top, left: Math.min(box.left, innerWidth - 440) }}>
      <header>{documentName(uri)}{part && ` › ${part}`}</header>
      <FileBody uri={uri} part={part} label={null} isPreview />
    </div>
  );
}

windowContributions.register('linkPreview', LinkPreview, [IInstantiationService, IDocumentIndex, IEditorService]);
