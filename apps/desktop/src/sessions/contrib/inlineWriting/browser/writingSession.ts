import type { Target, Uri } from 'contracts';
import { createId } from '../../../../base/common/ids';
import { createInlineCompletion, type CompletionState } from 'inline-completion';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable, toDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import type { IDocumentView } from '../../../../editor/common/documentView';
import type { IDocumentWriting, WritingPlace } from '../../../../editor/common/documentWriting';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { askedIn, IQuickAskService } from '../../../../platform/quickAsk/common/quickAsk';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { IMaterialService } from '../../../services/materials/common/materials';
import { IJobOutcomes } from '../../../services/jobOutcomes/common/jobOutcomes';
import { IWritingGuides, type WritingGuide } from '../../../services/writingGuides/common/writingGuides';
import { AutoSuggestSetting } from '../common/inlineWriting';
import { CONTINUE_INSTRUCTION, continuePrompt, EDIT_INSTRUCTION, editPrompt, readEditAnswer, type EditAnswer } from '../common/prompts';
import { IWritingSessions, type ISuggesting } from '../common/writingSessions';
import { EditSession, type EditGiven } from './editSession';

const FEATURE = 'ai.inline';
/** 그 글이 있는 곳. 글이 없으면 문서만. 똑같은 글이 여럿이어도 앞뒤 글로 가린다 */
const quoteIn = (uri: Uri, exact: string, before = '', after = ''): Target => askedIn(uri, exact.trim() === '' ? null : { kind: 'quote', exact, prefix: before.slice(-24), suffix: after.slice(0, 24) });

/** 끝의 글자만. 편집기가 빈칸을 다르게 적어도 같은 글로 본다 */
const plainEnd = (text: string): string => text.replace(/\s+/g, '').slice(-60);

/** 열려 있는 문서 하나에서 쓰는 동안 */
export class WritingSession extends Disposable implements ISuggesting {
  readonly completion = new ObservableValue<CompletionState>({ status: 'idle' });
  readonly edit: EditSession;
  private readonly engine;
  /** 이번 제안이 읽을 것으로 정해 준 자료. 다듬을 때도 이것을 읽는다 */
  private materials: WritingGuide['materials'];
  /** 사람이 부탁해 짓는 제안의 이름. 저절로 짓는 것이면 null */
  private asked: string | null = null;
  /** 새로 부탁하면 새 세션, 다듬으면 같은 세션이다 */
  private continuing = '';
  /** 띄워 둔 제안. 글에 들어가면 어느 일의 것이었는지 남긴다 */
  private offered: { jobId: string; text: string } | null = null;
  private readonly jobOf = new WeakMap<EditAnswer, string>();

  constructor(private readonly uri: Uri, readonly writing: IDocumentWriting, ask: IQuickAskService, guide: (given?: EditGiven) => Promise<WritingGuide>, isAuto: () => boolean, telemetry?: ITelemetryService, onApplied?: (jobId: string, isApplied: boolean, text: string) => void) {
    super();
    this.onApplied = onApplied;
    this.onInserted = (jobId, place) => ask.moved(jobId, place);
    this.engine = createInlineCompletion<WritingPlace>({
      auto: isAuto,
      show: (text) => writing.suggest(text),
      request: async (place, { signal: given, instruction, previous }) => {
        const title = this.asked;
        const write = async (signal: AbortSignal) => {
          if (instruction === null) this.materials = undefined;
          const own = await guide();
          return ask.ask({ feature: FEATURE, instruction: CONTINUE_INSTRUCTION, prompt: continuePrompt(place, this.materials ? { ...own, materials: this.materials } : own, instruction === null ? null : { instruction, previous }) }, signal);
        };
        const work = () => {
          this.offered = null;
          if (title === null) return write(given);
          if (previous === null) this.continuing = createId('continue');
          const writeAsked = async (signal: AbortSignal, jobId: string) => {
            const text = await write(signal);
            this.offered = { jobId, text };
            return text;
          };
          const above = place.blockBefore.trim() === '' ? (place.before.trimEnd().split('\n').at(-1) ?? '') : place.blockBefore;
          return ask.work({ kind: 'ask.continue', title, session: this.continuing, places: [quoteIn(uri, above)], ended: (text) => ({ summary: '제안을 띄웠습니다', answer: text }) }, writeAsked, given);
        };
        return telemetry ? telemetry.measure('features.inlineWriting.suggest', { attributes: { refined: instruction !== null } }, work) : work();
      },
    });
    this.register(toDisposable(this.engine.subscribe(() => this.completion.set(this.engine.getState()))));
    this.register(toDisposable(() => this.engine.dispose()));
    this.last = this.whereAmI();
    this.register(writing.onDidMove(() => this.moved()));
    this.edit = this.register(
      new EditSession(writing, async (request, given) => {
        const { selected, before, after, instruction } = request;
        const write = async (signal: AbortSignal, jobId: string) => {
          const answer = readEditAnswer(await ask.ask({ feature: FEATURE, instruction: EDIT_INSTRUCTION, prompt: editPrompt(request, await guide(request.given)) }, signal));
          if (!answer) throw new AppError('invalid', '빈 답이 왔습니다', { retryable: true });
          this.jobOf.set(answer, jobId);
          return answer;
        };
        const work = () =>
          ask.work(
            { kind: 'ask.edit', title: instruction, session: request.session, quote: selected, places: [quoteIn(uri, selected, before, after)], ended: ({ text, changes }) => ({ summary: changes.map(({ what }) => what).join(', ') || '고쳤습니다', places: [quoteIn(uri, text, before, after)], answer: changes.length === 0 ? text : `${text}\n\n${changes.map(({ what }) => `- ${what}`).join('\n')}` }) },
            write,
            given,
          );
        return telemetry ? telemetry.measure('features.inlineWriting.edit', work) : work();
      }, (answer, isApplied) => {
        const jobId = this.jobOf.get(answer);
        if (jobId !== undefined) onApplied?.(jobId, isApplied, answer.text);
      }),
    );
  }

  async suggest(instruction?: string, materials?: WritingGuide['materials'], title = instruction): Promise<void> {
    const place = this.writing.place();
    if (!place) throw new AppError('invalid', '이어 쓸 자리에 커서를 두세요');
    if (materials) this.materials = materials;
    this.asked = title ?? '이어 쓸 글 제안';
    // 부탁은 부르는 그 자리에서 나가므로 바로 지운다. 나중에 저절로 짓는 것에 붙지 않는다
    const asking = this.engine.ask(place, instruction);
    this.asked = null;
    await asking;
  }
  offer(text: string): void {
    const place = this.writing.place();
    if (!place) throw new AppError('invalid', '넣을 자리에 커서를 두세요');
    this.engine.offer(place, text);
  }
  accept(): void {
    this.writing.accept('all');
    this.engine.accepted();
  }
  dismiss(): void {
    this.engine.dismissed();
  }

  /** 보이던 제안이 커서도 글도 그대로인데 사라졌으면 사람이 Esc로 버린 것이다 */
  private last: string;
  private readonly onInserted: (jobId: string, place: Target) => void;
  private readonly onApplied: ((jobId: string, isApplied: boolean, text: string) => void) | undefined;
  private whereAmI(place = this.writing.place()): string {
    return place ? `${place.before}\u0000${place.after}` : '';
  }
  private moved(): void {
    const place = this.writing.place();
    const at = this.whereAmI(place);
    const { offered } = this;
    if (offered && place && plainEnd(offered.text) !== '' && plainEnd(place.before).endsWith(plainEnd(offered.text))) {
      this.offered = null;
      this.onApplied?.(offered.jobId, true, offered.text);
      this.onInserted(offered.jobId, quoteIn(this.uri, offered.text, place.before.slice(0, Math.max(0, place.before.length - offered.text.length)), place.after));
    }
    const isDismissed = at === this.last && this.engine.getState().status === 'shown' && this.writing.suggestion() === null;
    const isSamePlace = at === this.last;
    this.last = at;
    if (isDismissed) this.engine.dismissed();
    else if (!isSamePlace) this.engine.moved(place);
  }
}

export class WritingSessions implements IWritingSessions<WritingSession> {
  private readonly sessions = new WeakMap<IDocumentWriting, WritingSession>();
  constructor(private readonly ask: IQuickAskService, private readonly settings: ISettingsService, private readonly entitlements: IEntitlementService, private readonly guides: IWritingGuides, private readonly materials: IMaterialService, private readonly telemetry: ITelemetryService, private readonly outcomes: IJobOutcomes) {}

  /** 문서의 서재에, 이번에 붙인 것을 더한다 */
  private async guideOf(uri: Uri, given?: EditGiven): Promise<WritingGuide> {
    const guide = await this.guides.of(uri);
    if (!given) return guide;
    const attached = await Promise.all(given.materials.map(async (material) => ({ title: material.title, text: (await this.materials.read(material)).text })));
    return { ...guide, materials: [...attached, ...(given.withLibrary ? (guide.materials ?? []) : [])] };
  }

  of(view: IDocumentView): WritingSession | null {
    const writing = view.writing.get();
    if (!writing) return null;
    let session = this.sessions.get(writing);
    if (!session) {
      const auto = this.settings.observe(AutoSuggestSetting);
      session = new WritingSession(view.uri, writing, this.ask, (given) => this.guideOf(view.uri, given), () => auto.get() && this.entitlements.has(FEATURE), this.telemetry, (jobId, isApplied, text) => void this.outcomes.setApplied(jobId, view.uri, isApplied, text).catch(onUnexpectedError));
      this.sessions.set(writing, session);
      const created = session;
      // 편집기가 닫히면 함께 끝난다
      const subscription = view.writing.onDidChange((next) => {
        if (next === writing) return;
        subscription.dispose();
        created.dispose();
      });
    }
    return session;
  }
}
registerSingleton(IWritingSessions, WritingSessions, [IQuickAskService, ISettingsService, IEntitlementService, IWritingGuides, IMaterialService, ITelemetryService, IJobOutcomes]);
