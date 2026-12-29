import type { Anchor, Uri } from 'contracts';
import { readElementText } from '../../base/browser/dom';
import { setHighlight } from '../../base/browser/highlights';
import { Emitter } from '../../base/common/event';
import { ObservableValue } from '../../base/common/observable';
import type { ITelemetryService } from '../../platform/telemetry/common/telemetry';
import { countBefore, findPlain, locate, nodeAt, plainOf, plainOfMarkdown, quoteAt, type TextSpan } from '../common/anchors';
import type { IDocumentWriting } from '../common/documentWriting';
import type { DocumentCaret, DocumentSelection, IDocumentView } from '../common/documentView';
import { DocumentPicks } from './documentPicks';
import { readBlocks } from '../common/documentText';
import { isMarkdown, isOutline } from '../common/editorRegistry';
import type { ITextModel } from '../common/textModel';
import type { EditorControls } from './editorPane';

const FLASH_MS = 1600;
/** 편집기마다의 한 줄: Markdown의 블록, 아웃라인의 불릿 */
const LINE = '.bn-block-content, [data-row-id]';
/** 다시 그려져도 남는 번호 */
const lineIdOf = (line: HTMLElement | null): string | null => line?.dataset.rowId ?? line?.closest<HTMLElement>('[data-id]')?.dataset.id ?? null;

/** 그려진 문서에서 자리를 찾는다. 편집기의 속을 모르고, 보이는 글과 파일의 글을 맞대어 찾는다 */
export class DocumentViewHandle implements IDocumentView {
  private readonly laidOut = new Emitter<void>();
  readonly onDidLayout = this.laidOut.event;
  readonly writing = new ObservableValue<IDocumentWriting | null>(null);
  private ready: EditorControls | null = null;
  /** 커서가 마지막으로 있던 줄. 옆 칸의 단추를 눌러도 잊지 않는다 */
  private line: string | null = null;
  private readonly remember = () => {
    const { anchorNode } = document.getSelection() ?? {};
    const near = anchorNode instanceof Element ? anchorNode : anchorNode?.parentElement;
    if (near && this.content.contains(near)) this.line = lineIdOf(near.closest<HTMLElement>(LINE)) ?? this.line;
  };

  readonly picks: DocumentPicks;

  constructor(
    private readonly model: ITextModel,
    /** 스크롤되는 상자 */
    readonly element: HTMLElement,
    /** 비우면 재지 않는다. 앱 밖의 창(찍기)이 그렇다 */
    readonly telemetry?: Pick<ITelemetryService, 'observe'>,
  ) {
    document.addEventListener('selectionchange', this.remember);
    const own = () => this.content;
    this.picks = new DocumentPicks(model, {
      get content() {
        return own();
      },
      spanOf: (range) => this.spanOf(range),
      selection: () => this.selection(),
      selectedRange: () => this.selectedRange(),
      has: ({ anchor }) => this.sourceText().locate(anchor) !== null,
    });
  }

  get controls(): EditorControls | null {
    return this.ready;
  }
  set controls(controls: EditorControls | null) {
    this.ready = controls;
    this.writing.set(controls?.writing ?? null);
    this.picks.setPicker(controls?.blocks ?? null);
  }
  get uri(): Uri {
    return this.model.uri;
  }
  layout(): void {
    this.laidOut.fire();
    this.picks.refresh();
  }

  /** 자리마다 화면의 범위. 못 찾은 것은 null */
  rangesOf(anchors: readonly Anchor[]): (Range | null)[] {
    if (anchors.length === 0) return [];
    const area = this.sourceArea;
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
    const area = this.sourceArea;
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
    const area = this.sourceArea;
    if (area) {
      const span = { start: area.selectionStart, end: area.selectionEnd };
      return span.start === span.end ? null : this.toSelection(this.model.text.slice(span.start, span.end), span);
    }
    const selected = document.getSelection();
    const text = selected?.toString().trim();
    if (!selected || !text || selected.rangeCount === 0 || !this.content.contains(selected.anchorNode)) return null;
    return this.selectionOf(selected.getRangeAt(0), text);
  }

  caret(): DocumentCaret | null {
    const area = this.sourceArea;
    if (area) {
      const { text } = this.model;
      const startOf = (at: number) => text.lastIndexOf('\n', at - 1) + 1;
      const endOf = (at: number) => (text.indexOf('\n', at) < 0 ? text.length : text.indexOf('\n', at));
      const own = area.selectionStart;
      let start = startOf(own);
      while (start > 0 && text.slice(start, endOf(start)).trim() === '') start = startOf(start - 1);
      const span = { start, end: endOf(start) };
      const line = text.slice(span.start, span.end);
      return line.trim() === '' ? { text: '', anchor: null, isBelow: true } : { ...this.toSelection(line, span), isBelow: own > span.end };
    }
    this.remember();
    const all = [...this.content.querySelectorAll<HTMLElement>(LINE)];
    const line = all.find((each) => lineIdOf(each) === this.line) ?? all.at(-1);
    if (!line) return null;
    if (isOutline(this.uri)) {
      const nodeId = line.dataset.rowId!;
      return { text: readBlocks(this.uri, this.model.text).find((block) => block.nodeId === nodeId)?.text ?? '', anchor: { kind: 'node', nodeId, range: null }, isBelow: false };
    }
    const written = all.slice(0, all.indexOf(line) + 1).findLast(({ textContent }) => textContent.trim() !== '');
    if (!written) return { text: '', anchor: null, isBelow: true };
    const range = document.createRange();
    range.selectNodeContents(written);
    return { ...this.selectionOf(range, written.textContent.trim()), isBelow: written !== line };
  }

  private selectedRange(): Range | null {
    const selected = document.getSelection();
    return !this.sourceArea && !isOutline(this.uri) && selected && selected.rangeCount > 0 && this.content.contains(selected.anchorNode) ? selected.getRangeAt(0) : null;
  }
  /** 그려진 글의 범위에서 보이는 글자만. 그 글이 앞에 몇 번 더 나오는지도 */
  private shownIn(range: Range): { wanted: string; nth: number } {
    const shown = readElementText(this.content);
    const start = shown.offsetOf(range.startContainer, range.startOffset);
    const end = shown.offsetOf(range.endContainer, range.endOffset);
    const plain = plainOf(shown.text);
    const from = plain.at.findIndex((at) => at >= start);
    const wanted = from < 0 ? '' : plain.text.slice(from, plain.at.findLastIndex((at) => at < end) + 1);
    return { wanted, nth: countBefore(plain.text, wanted, from) + 1 };
  }
  private spanOf(range: Range): TextSpan | null {
    const { wanted, nth } = this.shownIn(range);
    return findPlain(plainOfMarkdown(this.model.text), wanted, nth);
  }
  /** 그려진 글의 범위를 파일의 자리로 */
  private selectionOf(range: Range, text: string): DocumentSelection {
    const { wanted, nth } = this.shownIn(range);
    if (isOutline(this.uri)) {
      const block = readBlocks(this.uri, this.model.text).find((candidate) => plainOf(candidate.text).text.includes(wanted));
      return { text, anchor: block ? { kind: 'node', nodeId: block.nodeId, range: null } : { kind: 'quote', exact: text, prefix: '', suffix: '' } };
    }
    const span = findPlain(plainOfMarkdown(this.model.text), wanted, nth);
    return span ? this.toSelection(text, span) : { text, anchor: { kind: 'quote', exact: text, prefix: '', suffix: '' } };
  }

  caretAfter(anchor: Anchor, isBelow = false): boolean {
    const range = this.rangeOf(anchor);
    const writing = this.writing.get();
    if (!range || !writing) return false;
    if (isBelow) writing.caretBelow(range.endContainer);
    else writing.caretAt(range.endContainer, range.endOffset);
    return true;
  }
  focus(): void {
    this.controls?.focus();
  }
  find(): boolean {
    this.controls?.find?.();
    return this.controls?.find !== undefined;
  }
  dispose(): void {
    this.picks.dispose();
    this.laidOut.dispose();
    document.removeEventListener('selectionchange', this.remember);
  }

  /** 파일의 글을 그대로 고치는 칸. 글 위에 뜬 댓글 같은 것의 쓰는 칸과 헷갈리지 않는다 */
  private get sourceArea(): HTMLTextAreaElement | null {
    return this.element.querySelector<HTMLTextAreaElement>('textarea.app-text-editor');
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
