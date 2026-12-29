import type { Uri } from 'contracts';
import { createInlineCompletion, type CompletionState } from 'inline-completion';
import { Disposable, toDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import type { IDocumentView } from '../../../../editor/common/documentView';
import type { IDocumentWriting, WritingPlace } from '../../../../editor/common/documentWriting';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IQuickAskService } from '../../../../platform/quickAsk/common/quickAsk';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { IMaterialService } from '../../../services/materials/common/materials';
import { IWritingGuides, type WritingGuide } from '../../../services/writingGuides/common/writingGuides';
import { AutoSuggestSetting } from '../common/inlineWriting';
import { CONTINUE_INSTRUCTION, continuePrompt, EDIT_INSTRUCTION, editPrompt, readEditAnswer } from '../common/prompts';
import { IWritingSessions, type ISuggesting } from '../common/writingSessions';
import { EditSession, type EditGiven } from './editSession';

const FEATURE = 'ai.inline';

/** 열려 있는 문서 하나에서 쓰는 동안 */
export class WritingSession extends Disposable implements ISuggesting {
  readonly completion = new ObservableValue<CompletionState>({ status: 'idle' });
  readonly edit: EditSession;
  private readonly engine;
  /** 이번 제안이 읽을 것으로 정해 준 자료. 다듬을 때도 이것을 읽는다 */
  private materials: WritingGuide['materials'];

  constructor(readonly writing: IDocumentWriting, ask: IQuickAskService, guide: (given?: EditGiven) => Promise<WritingGuide>, isAuto: () => boolean, telemetry?: ITelemetryService) {
    super();
    this.engine = createInlineCompletion<WritingPlace>({
      auto: isAuto,
      show: (text) => writing.suggest(text),
      request: async (place, { signal, instruction, previous }) => {
        const work = async () => {
          if (instruction === null) this.materials = undefined;
          const own = await guide();
          return ask.ask({ feature: FEATURE, instruction: CONTINUE_INSTRUCTION, prompt: continuePrompt(place, this.materials ? { ...own, materials: this.materials } : own, instruction === null ? null : { instruction, previous }) }, signal);
        };
        return telemetry ? telemetry.measure('features.inlineWriting.suggest', { attributes: { refined: instruction !== null } }, work) : work();
      },
    });
    this.register(toDisposable(this.engine.subscribe(() => this.completion.set(this.engine.getState()))));
    this.register(toDisposable(() => this.engine.dispose()));
    this.last = this.whereAmI();
    this.register(writing.onDidMove(() => this.moved()));
    this.edit = this.register(
      new EditSession(writing, async (request, signal) => {
        const work = async () => {
          const answer = readEditAnswer(await ask.ask({ feature: FEATURE, instruction: EDIT_INSTRUCTION, prompt: editPrompt(request, await guide(request.given)) }, signal));
          if (!answer) throw new AppError('invalid', '빈 답이 왔습니다', { retryable: true });
          return answer;
        };
        return telemetry ? telemetry.measure('features.inlineWriting.edit', work) : work();
      }),
    );
  }

  async suggest(instruction?: string, materials?: WritingGuide['materials']): Promise<void> {
    const place = this.writing.place();
    if (!place) throw new AppError('invalid', '이어 쓸 자리에 커서를 두세요');
    if (materials) this.materials = materials;
    await this.engine.ask(place, instruction);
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
  private whereAmI(place = this.writing.place()): string {
    return place ? `${place.before}\u0000${place.after}` : '';
  }
  private moved(): void {
    const place = this.writing.place();
    const at = this.whereAmI(place);
    const isDismissed = at === this.last && this.engine.getState().status === 'shown' && this.writing.suggestion() === null;
    const isSamePlace = at === this.last;
    this.last = at;
    if (isDismissed) this.engine.dismissed();
    else if (!isSamePlace) this.engine.moved(place);
  }
}

export class WritingSessions implements IWritingSessions<WritingSession> {
  private readonly sessions = new WeakMap<IDocumentWriting, WritingSession>();
  constructor(private readonly ask: IQuickAskService, private readonly settings: ISettingsService, private readonly entitlements: IEntitlementService, private readonly guides: IWritingGuides, private readonly materials: IMaterialService, private readonly telemetry?: ITelemetryService) {}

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
      session = new WritingSession(writing, this.ask, (given) => this.guideOf(view.uri, given), () => auto.get() && this.entitlements.has(FEATURE), this.telemetry);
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
registerSingleton(IWritingSessions, WritingSessions, [IQuickAskService, ISettingsService, IEntitlementService, IWritingGuides, IMaterialService, ITelemetryService]);
