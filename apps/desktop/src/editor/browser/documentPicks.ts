import { Debouncer } from '../../base/common/async';
import { Disposable, toDisposable } from '../../base/common/lifecycle';
import { ObservableValue } from '../../base/common/observable';
import { quoteAt, spanOfBlocks, type TextSpan } from '../common/anchors';
import type { DocumentPick, DocumentSelection, IDocumentPicks, PickedPlace } from '../common/documentView';
import type { ITextModel } from '../common/textModel';
import type { BlockPicker, PickedRun } from './editorPane';

/** 고르는 동안에는 기다리고, 잠잠해지면 읽는다 */
const SETTLE_MS = 120;

/** 그려진 문서에 묻는 것 */
export interface PickSource {
  readonly content: Element;
  /** 화면의 범위가 파일의 어디인지 */
  spanOf(range: Range): TextSpan | null;
  selection(): DocumentSelection | null;
  /** 화면에서 끌어 고른 범위. 파일의 글자를 그대로 고치는 칸이면 null */
  selectedRange(): Range | null;
  /** 그 자리가 아직 문서에 있는지 */
  has(place: DocumentSelection): boolean;
}

/** 문서에서 고른 것. 채팅에 말을 쓰러 가도 잊지 않고, 문서에서 다른 곳을 누르면 바뀐다 */
export class DocumentPicks extends Disposable implements IDocumentPicks {
  readonly current = new ObservableValue<DocumentPick | null>(null);
  private readonly settling = this.register(new Debouncer(SETTLE_MS));
  private picker: BlockPicker | null = null;
  private stopPicker: (() => void) | null = null;

  constructor(
    private readonly model: ITextModel,
    private readonly source: PickSource,
  ) {
    super();
    const changed = () => {
      if (this.isInside(document.getSelection()?.anchorNode)) this.schedule();
    };
    document.addEventListener('selectionchange', changed);
    this.register(toDisposable(() => document.removeEventListener('selectionchange', changed)));
    this.register(toDisposable(() => this.stopPicker?.()));
  }

  setPicker(picker: BlockPicker | null): void {
    this.stopPicker?.();
    this.picker = picker;
    this.stopPicker = picker?.watch(() => this.schedule()) ?? null;
  }

  settle(): void {
    void this.settling.flush();
  }
  read(): DocumentPick | null {
    const ids = this.picker?.picked() ?? [];
    if (ids.length > 0) return this.ofBlocks(ids);
    const selected = this.source.selection();
    if (!selected || selected.text.trim() === '') {
      // 문서 밖을 눌러 화면의 선택이 풀렸어도 고른 것은 그대로다
      return this.isInside(document.getSelection()?.anchorNode) ? null : this.current.get();
    }
    // 블록 번호는 글이 바뀌면 달라지고 하나만 가리킨다. 고른 글로 적는다
    const range = this.source.selectedRange();
    const span = range && this.source.spanOf(range);
    return { kind: 'text', places: [{ text: selected.text, anchor: span ? quoteAt(this.model.text, span) : selected.anchor, blocks: null }] };
  }
  ofBlocks(ids: readonly string[]): DocumentPick | null {
    const runs = this.picker?.read(ids) ?? [];
    return runs.length === 0 ? null : { kind: 'blocks', places: runs.map((run) => this.placeOf(run)) };
  }
  clear(): void {
    this.settling.cancel();
    this.picker?.clear();
    this.settling.cancel();
    this.current.set(null);
  }
  /** 글이 다시 그려졌다. 고른 자리가 없어졌으면 다시 읽는다 */
  refresh(): void {
    const pick = this.current.get();
    if (pick && !pick.places.every((place) => this.source.has(place))) this.schedule();
  }

  private schedule(): void {
    this.settling.schedule(() => {
      const next = this.read();
      const lost = next !== null && next === this.current.get() && !next.places.every((place) => this.source.has(place));
      if (lost) this.current.set(null);
      else if (JSON.stringify(next) !== JSON.stringify(this.current.get())) this.current.set(next);
    });
  }
  private isInside(node: Node | null | undefined): boolean {
    const { content } = this.source;
    const element = node instanceof Element ? node : node?.parentElement;
    if (!element || !content.contains(element)) return false;
    // 글 안에 넣은 편집기의 글은 이 문서의 것이 아니다
    const editor = element.closest('.bn-editor');
    return editor === null || editor === content;
  }
  private placeOf({ ids, markdown, text: shownText, first, last, nth, anchor }: PickedRun): PickedPlace {
    const text = shownText || markdown;
    if (anchor) return { text, anchor, blocks: ids.length };
    if (first && last) {
      const range = document.createRange();
      range.setStart(first, 0);
      range.setEnd(last, last.childNodes.length);
      const span = spanOfBlocks(this.model.text, { markdown, shown: this.source.spanOf(range), nth });
      if (span) return { text, anchor: quoteAt(this.model.text, span), blocks: ids.length };
    }
    const fallback: PickedPlace['anchor'] =
      markdown || text
        ? { kind: 'quote', exact: markdown || text, prefix: '', suffix: '' }
        : { kind: 'node', nodeId: ids[0]!, range: null };
    return { text, anchor: fallback, blocks: ids.length };
  }
}
