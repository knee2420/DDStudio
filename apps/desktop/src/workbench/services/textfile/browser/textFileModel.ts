import type { Uri, Version } from 'contracts';
import { Emitter } from '../../../../base/common/event';
import { ObservableValue } from '../../../../base/common/observable';
import type { TextChange } from '../../../../editor/common/textModel';
import type { ITextFileModel, TextFileStatus } from '../common/textfiles';

export class TextFileModel implements ITextFileModel {
  private readonly emitter = new Emitter<TextChange>();
  readonly onDidChange = this.emitter.event;
  readonly status = new ObservableValue<TextFileStatus>({ kind: 'saved' });
  baseline: string | null = null;
  /** 디스크에 있는 것으로 아는 글 */
  savedText: string;

  constructor(
    readonly uri: Uri,
    public text: string,
    public version: Version | null,
    private readonly touched: (model: TextFileModel) => void,
  ) {
    this.savedText = text;
  }

  get fileText(): string {
    return this.baseline ?? this.text;
  }
  get unsaved(): boolean {
    return this.fileText !== this.savedText;
  }

  setText(text: string, { origin, by = null, view = null }: Pick<TextChange, 'origin'> & Partial<Pick<TextChange, 'by' | 'view'>>): void {
    if (text === this.text) return;
    const previous = this.text;
    this.text = text;
    this.emitter.fire({ text, previous, origin, by, view });
    this.touched(this);
  }

  setBaseline(text: string | null): void {
    if (text === this.baseline) return;
    this.baseline = text;
    this.touched(this);
  }

  dispose(): void {
    this.emitter.dispose();
  }
}
