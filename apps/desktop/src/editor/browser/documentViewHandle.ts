import type { Anchor, Uri } from 'contracts';
import { readElementText } from '../../base/browser/dom';
import { setHighlight } from '../../base/browser/highlights';
import { Emitter } from '../../base/common/event';
import { countBefore, findPlain, locate, nodeAt, plainOf, plainOfMarkdown, quoteAt, type TextSpan } from '../common/anchors';
import type { DocumentSelection, IDocumentView } from '../common/documentView';
import { readBlocks } from '../common/documentText';
import { isMarkdown, isOutline } from '../common/editorRegistry';
import type { ITextModel } from '../common/textModel';
import type { EditorControls } from './editorPane';

const FLASH_MS = 1600;

/** 그려진 문서에서 자리를 찾는다. 편집기의 속을 모르고, 보이는 글과 파일의 글을 맞대어 찾는다 */
export class DocumentViewHandle implements IDocumentView {
  private readonly laidOut = new Emitter<void>();
  readonly onDidLayout = this.laidOut.event;
  controls: EditorControls | null = null;

  constructor(
    private readonly model: ITextModel,
    /** 스크롤되는 상자 */
    readonly element: HTMLElement,
  ) {}

  get uri(): Uri {
    return this.model.uri;
  }
  layout(): void {
    this.laidOut.fire();
  }

  /** 자리마다 화면의 범위. 못 찾은 것은 null */
  rangesOf(anchors: readonly Anchor[]): (Range | null)[] {
    if (anchors.length === 0) return [];
    const area = this.element.querySelector('textarea');
    if (area) return anchors.map(() => null);
    const shown = readElementText(this.content);
    const plainShown = plainOf(shown.text);
    const source = this.sourceText();
    const plainSource = source.markdown ? plainOfMarkdown(source.text) : plainOf(source.text);
    return anchors.map((anchor) => {
      const span = source.locate(anchor);
      if (!span) return null;
      const from = plainSource.at.findIndex((at) => at >= span.start);
      const wanted = from < 0 ? '' : plainSource.text.slice(from, plainSource.at.findLastIndex((at) => at < span.end) + 1);
      const found = findPlain(plainShown, wanted, countBefore(plainSource.text, wanted, from) + 1);
      return found && shown.range(found.start, found.end);
    });
  }
  rangeOf(anchor: Anchor): Range | null {
    return this.rangesOf([anchor])[0] ?? null;
  }

  /** 범위가 스크롤되는 글 전체에서 어디쯤인지. 0부터 1 */
  positionOf(range: Range): number {
    const { scrollHeight, scrollTop } = this.element;
    return Math.min(1, Math.max(0, (range.getBoundingClientRect().top - this.element.getBoundingClientRect().top + scrollTop) / Math.max(1, scrollHeight)));
  }

  reveal(anchor: Anchor): boolean {
    const area = this.element.querySelector('textarea');
    if (area) {
      const span = locate(this.uri, this.model.text, anchor);
      if (!span) return false;
      area.focus();
      area.setSelectionRange(span.start, span.end);
      return true;
    }
    const range = this.rangeOf(anchor);
    if (!range) return false;
    this.show(range);
    return true;
  }

  /** 가운데로 옮기고 잠깐 밝힌다 */
  show(range: Range): void {
    const box = range.getBoundingClientRect();
    const own = this.element.getBoundingClientRect();
    this.element.scrollTo({ top: this.element.scrollTop + box.top - own.top - Math.max(40, (own.height - box.height) / 2) });
    const flash = setHighlight('app-flash', this, [range]);
    setTimeout(() => flash.dispose(), FLASH_MS);
  }

  selection(): DocumentSelection | null {
    const area = this.element.querySelector('textarea');
    if (area) {
      const span = { start: area.selectionStart, end: area.selectionEnd };
      return span.start === span.end ? null : this.toSelection(this.model.text.slice(span.start, span.end), span);
    }
    const selected = document.getSelection();
    const text = selected?.toString().trim();
    if (!selected || !text || selected.rangeCount === 0 || !this.content.contains(selected.anchorNode)) return null;
    const range = selected.getRangeAt(0);
    const shown = readElementText(this.content);
    const start = shown.offsetOf(range.startContainer, range.startOffset);
    const end = shown.offsetOf(range.endContainer, range.endOffset);
    const plainShown = plainOf(shown.text);
    const from = plainShown.at.findIndex((at) => at >= start);
    const wanted = from < 0 ? '' : plainShown.text.slice(from, plainShown.at.findLastIndex((at) => at < end) + 1);
    if (isOutline(this.uri)) {
      const block = readBlocks(this.uri, this.model.text).find((candidate) => plainOf(candidate.text).text.includes(wanted));
      return { text, anchor: block ? { kind: 'node', nodeId: block.nodeId, range: null } : { kind: 'quote', exact: text, prefix: '', suffix: '' } };
    }
    const plainSource = plainOfMarkdown(this.model.text);
    const span = findPlain(plainSource, wanted, countBefore(plainShown.text, wanted, from) + 1);
    return span ? this.toSelection(text, span) : { text, anchor: { kind: 'quote', exact: text, prefix: '', suffix: '' } };
  }

  focus(): void {
    this.controls?.focus();
  }
  find(): boolean {
    this.controls?.find?.();
    return this.controls?.find !== undefined;
  }
  dispose(): void {
    this.laidOut.dispose();
  }

  /** 글이 든 곳. 단추와 메뉴의 글은 세지 않는다 */
  private get content(): Element {
    return this.element.querySelector('.bn-editor, .dd-outline') ?? this.element;
  }

  private toSelection(text: string, span: TextSpan): DocumentSelection {
    return { text, anchor: nodeAt(this.uri, this.model.text, span) ?? quoteAt(this.model.text, span) };
  }

  /** 아웃라인은 파일이 JSON이라 불릿의 글만 이어 붙인 것에서 찾는다 */
  private sourceText(): { text: string; markdown: boolean; locate(anchor: Anchor): TextSpan | null } {
    const { uri, model } = this;
    if (!isOutline(uri)) return { text: model.text, markdown: isMarkdown(uri), locate: (anchor) => locate(uri, model.text, anchor) };
    let text = '';
    const spans = new Map<string, TextSpan>();
    for (const block of readBlocks(uri, model.text)) {
      if (!block.inView) continue;
      spans.set(block.nodeId, { start: text.length, end: text.length + block.text.length });
      text += `${block.text}\n`;
    }
    return {
      text,
      markdown: true,
      locate(anchor) {
        if (anchor.kind !== 'node') return locate('x.txt', text, anchor);
        const span = spans.get(anchor.nodeId);
        return span && anchor.range ? { start: span.start + anchor.range.start, end: Math.min(span.end, span.start + anchor.range.end) } : (span ?? null);
      },
    };
  }
}
