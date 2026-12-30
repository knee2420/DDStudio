import type { CommentMaterial } from 'contracts';
import type { IDocumentWriting, WritingRange } from '../../../../editor/common/documentWriting';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { AppError, isAppError } from '../../../../platform/ipc/common/appError';
import { createId } from '../../../../base/common/ids';
import type { EditAnswer } from '../common/prompts';

export type EditStep =
  | { kind: 'asking' }
  | { kind: 'running' }
  | { kind: 'failed'; error: AppError }
  /** 본문에 들어갔거나, 뺐거나 */
  | { kind: 'answered'; answer: EditAnswer; applied: boolean };
/** 고칠 때 함께 읽을 것 */
export interface EditGiven {
  materials: readonly CommentMaterial[];
  /** 서재에서 체크한 자료도 */
  withLibrary: boolean;
}
export interface EditState {
  /** 창을 연 동안은 다시 시켜도 같은 세션이다 */
  session: string;
  selected: string;
  range: WritingRange;
  instruction: string;
  given: EditGiven;
  step: EditStep;
}
export type AskEdit = (request: { selected: string; before: string; after: string; instruction: string; previous: string | null; given: EditGiven; session: string }, signal: AbortSignal) => Promise<EditAnswer>;

/** 고른 글 하나를 고치는 동안. 받은 글은 바로 넣고, 마음에 들지 않으면 뺀다 */
export class EditSession extends Disposable {
  readonly state = new ObservableValue<EditState | null>(null);
  private running: AbortController | null = null;

  constructor(
    private readonly writing: IDocumentWriting,
    private readonly ask: AskEdit,
    /** 받은 글을 넣었거나 다시 뺐다 */
    private readonly onApplied?: (answer: EditAnswer, isApplied: boolean) => void,
  ) {
    super();
  }

  open(): boolean {
    const range = this.writing.selected();
    const selected = range && this.writing.read(range).trim();
    if (!range || !selected) return false;
    this.running?.abort();
    this.state.set({ session: `edit/${createId('edit')}`, range, selected, instruction: '', given: { materials: [], withLibrary: true }, step: { kind: 'asking' } });
    return true;
  }

  async run(instruction: string, given = this.state.get()?.given): Promise<void> {
    const before = this.state.get();
    if (!before || !given || instruction.trim() === '') return;
    // 다시 시키면 앞의 답은 빼고 처음 글에서 시작한다
    if (before.step.kind === 'answered' && before.step.applied && !this.revert()) return;
    const previous = before.step.kind === 'answered' ? before.step.answer.text : null;
    const running = (this.running = new AbortController());
    this.change({ instruction, given, step: { kind: 'running' } });
    try {
      const answer = await this.ask({ ...this.writing.around(this.state.get()!.range), selected: before.selected, instruction, previous, given, session: before.session }, running.signal);
      if (this.running !== running) return;
      this.change({ step: { kind: 'answered', answer, applied: false } });
      this.apply();
    } catch (error) {
      if (this.running !== running) return;
      this.change({ step: isAppError(error, 'cancelled') ? { kind: 'asking' } : { kind: 'failed', error: AppError.from(error) } });
    } finally {
      if (this.running === running) this.running = null;
    }
  }
  stop(): void {
    this.running?.abort();
    this.running = null;
    if (this.state.get()?.step.kind === 'running') this.change({ step: { kind: 'asking' } });
  }

  apply(): void {
    const now = this.state.get();
    if (now?.step.kind !== 'answered' || now.step.applied) return;
    this.put(now.selected, now.step.answer.text, { ...now.step, applied: true });
  }
  /** 처음 글로 되돌린다 */
  revert(): boolean {
    const now = this.state.get();
    if (now?.step.kind !== 'answered' || !now.step.applied) return true;
    return this.put(now.step.answer.text, now.selected, { ...now.step, applied: false });
  }
  close(): void {
    this.running?.abort();
    this.running = null;
    this.state.set(null);
  }
  override dispose(): void {
    this.close();
    super.dispose();
  }

  /** 그 자리에 있어야 할 글이 그대로일 때만 바꾼다. 그사이 사람이 고친 글을 덮지 않는다 */
  private put(expected: string, text: string, step: EditStep): boolean {
    const now = this.state.get()!;
    const isSame = plain(this.writing.read(now.range)) === plain(expected);
    const range = isSame ? this.writing.replace(now.range, text) : null;
    if (range) {
      this.change({ range, step });
      if (step.kind === 'answered') this.onApplied?.(step.answer, step.applied);
    } else this.change({ step: { kind: 'failed', error: new AppError('conflict', '그사이 이 글이 바뀌어 넣지 않았습니다', { hint: '글을 다시 골라 주세요' }) } });
    return range !== null;
  }
  private change(next: Partial<EditState>): void {
    const now = this.state.get();
    if (now) this.state.set({ ...now, ...next });
  }
}
/** 편집기가 Markdown을 다르게 적어도(`*`와 `-`) 같은 글로 본다 */
const plain = (text: string): string => text.replace(/[\s*_\-+>#|\\`]+/g, '');
