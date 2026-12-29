import { getInlineSuggestion, readMarkdown, readSelectedRange, readWritingPlace, watchWriting, type DocumentEditor } from 'editor-blocknote';
import { dropMarkdownAt, showDropAt } from 'editor-blocknote/react';
import { Emitter } from '../../../base/common/event';
import { Disposable, toDisposable } from '../../../base/common/lifecycle';
import type { IDocumentWriting, ScreenBox, ScreenPoint, WritingPlace, WritingRange } from '../../common/documentWriting';

/** Markdown 편집기에서 */
export class BlockWriting extends Disposable implements IDocumentWriting {
  private readonly moved = this.register(new Emitter<void>());
  readonly onDidMove = this.moved.event;

  constructor(private readonly editor: DocumentEditor) {
    super();
    this.register(toDisposable(watchWriting(editor, () => this.moved.fire())));
  }

  place(): WritingPlace | null {
    return readWritingPlace(this.editor);
  }
  suggestion(): string | null {
    return getInlineSuggestion(this.editor)?.text ?? null;
  }
  suggest(text: string | null): void {
    if (text === this.suggestion()) return;
    if (text === null) this.editor.commands.hideInlineSuggestion();
    else this.editor.commands.showInlineSuggestion(text);
  }
  accept(part: 'all' | 'word'): void {
    this.editor.commands.acceptInlineSuggestion(part);
    this.editor.focus();
  }

  selected(): WritingRange | null {
    return readSelectedRange(this.editor);
  }
  read(range: WritingRange): string {
    return readMarkdown(this.editor, range) ?? '';
  }
  around({ from, to }: WritingRange): { before: string; after: string } {
    const { doc } = this.editor.state;
    return { before: doc.textBetween(0, from, '\n'), after: doc.textBetween(to, doc.content.size, '\n') };
  }
  replace({ from, to }: WritingRange, markdown: string): WritingRange | null {
    const before = this.editor.state.doc.content.size;
    if (!this.editor.commands.replaceMarkdown({ at: { from, to }, markdown })) return null;
    return { from, to: Math.max(from, to + this.editor.state.doc.content.size - before) };
  }
  insert(markdown: string): WritingRange | null {
    const { $head } = this.editor.state.selection;
    const at = $head.parent.isTextblock ? $head.pos : this.editor.state.doc.content.size - 1;
    return this.replace({ from: at, to: at }, markdown);
  }
  showDrop(point: ScreenPoint, isInline: boolean): void {
    showDropAt(this.editor, point, isInline);
  }
  dropAt(point: ScreenPoint, markdown: string, isInline: boolean): void {
    dropMarkdownAt(this.editor, point, markdown, isInline);
    this.editor.focus();
  }
  caretAt(container: object, offset: number): void {
    this.editor.commands.setTextSelection(this.editor.view.posAtDOM(container as Node, offset));
    this.editor.focus();
  }
  caretBelow(container: object): void {
    const id = (container instanceof Element ? container : (container as Node).parentElement)?.closest('[data-id]')?.getAttribute('data-id');
    if (!id) return;
    const next = this.editor.getNextBlock(id);
    const isEmpty = next?.type === 'paragraph' && Array.isArray(next.content) && next.content.length === 0;
    const target = isEmpty ? next : this.editor.insertBlocks([{ type: 'paragraph' }], id, 'after')[0];
    if (target) this.editor.setTextCursorPosition(target.id, 'start');
    this.editor.focus();
  }
  undo(): void {
    this.editor.undo();
  }

  caretBox(): ScreenBox | null {
    const { head } = this.editor.state.selection;
    return this.rangeBox({ from: head, to: head });
  }
  rangeBox({ from, to }: WritingRange): ScreenBox | null {
    const last = this.editor.state.doc.content.size;
    const start = this.editor.view.coordsAtPos(Math.min(from, last));
    const end = this.editor.view.coordsAtPos(Math.min(to, last));
    return { left: Math.min(start.left, end.left), top: start.top, right: Math.max(start.right, end.right), bottom: end.bottom };
  }
}
