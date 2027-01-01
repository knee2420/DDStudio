import type { Decision, Denial as PlanDenial } from 'entitlement';
import { createPipeline, DeniedError, type Denial, type Pipeline } from 'pipeline';
import { IAuthHostService } from '../../auth/common/auth';
import { BlockedError, nameOfFeature } from '../../entitlement/common/entitlement';
import { IEntitlementHostService } from '../../entitlement/common/entitlementHost';
import type { Feature } from '../../entitlement/common/features';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { ITelemetryService } from '../../telemetry/common/telemetry';
import { IRequestPipeline, REQUEST_STAGES, type AppRequest, type RequestLine, type RequestStage } from '../common/requestPipeline';

const { login, team, plan } = REQUEST_STAGES;
const LOGIN_REQUIRED = 'login.required';
const POLICY_DENIED = 'policy.denied';

class RequestPipelineService implements IRequestPipeline {
  /** 나중에 더한 공통 단계. 새로 여는 통로에도 넣는다 */
  private readonly added = new Set<RequestStage>();
  private readonly lines = new Map<Pipeline<any, unknown>, Map<RequestStage, () => void>>();
  private readonly common: readonly RequestStage[];
  private readonly main: Pipeline<AppRequest, unknown>;

  constructor(
    private readonly auth: IAuthHostService,
    private readonly entitlements: IEntitlementHostService,
    private readonly telemetry: ITelemetryService,
  ) {
    this.common = [
      {
        name: login,
        run: async ({ feature }, { deny }) => {
          if (feature === null) return;
          await auth.ready;
          if (this.person === null) deny({ code: LOGIN_REQUIRED, data: { needs: await this.needsOf(feature) } });
        },
      },
      { name: team, run: async (request, { deny }) => this.refuse(request, deny, (denial) => denial.code === POLICY_DENIED) },
      { name: plan, run: async (request, { deny }) => this.refuse(request, deny, () => true) },
    ];
    this.main = this.make('request', []);
  }

  run: RequestLine['run'] = (ask, work, options) => this.pass(this.main, ask, work, options);

  open<Extra>(name: string, stages: readonly RequestStage<AppRequest & Extra>[]): RequestLine<Extra> {
    const pipeline = this.make(`request.${name}`, stages);
    return { run: (ask, work, options) => this.pass(pipeline, ask, work, options) };
  }

  use(stage: RequestStage): () => void {
    const entered: (() => void)[] = [];
    try {
      for (const [pipeline, removers] of this.lines) {
        const remove = pipeline.use(stage);
        removers.set(stage, remove);
        entered.push(() => (removers.delete(stage), remove()));
        // 자리가 어긋난 것은 첫 부탁이 아니라 더한 자리에서 드러난다
        pipeline.stages();
      }
    } catch (error) {
      // 일부 통로에만 걸린 채로 두지 않는다
      for (const undo of entered) undo();
      throw error;
    }
    this.added.add(stage);
    return () => {
      this.added.delete(stage);
      for (const removers of this.lines.values()) {
        removers.get(stage)?.();
        removers.delete(stage);
      }
    };
  }

  stages() {
    return this.main.stages();
  }

  allows(feature: Feature): boolean {
    return this.person !== null && this.entitlements.check(feature).allowed;
  }

  private get person() {
    return this.auth.current().identity;
  }

  private make(name: string, own: readonly RequestStage<any>[]): Pipeline<any, unknown> {
    const pipeline = createPipeline<any, unknown>({ name, stages: [...this.common, ...own], required: [...this.common, ...own].map((stage) => stage.name) });
    const removers = new Map<RequestStage, () => void>();
    for (const stage of this.added) removers.set(stage, pipeline.use(stage));
    this.lines.set(pipeline, removers);
    const { aroundStage } = this.telemetry;
    if (aroundStage) {
      pipeline.around((info, next) => {
        const { name: request, from, feature, room } = info.context as AppRequest;
        // 가르지 않는 화면의 부탁은 ipc가 이미 잰다. 실제 일의 시간은 전체에서 단계를 뺀 것이다
        if ((feature === null && room === undefined && from === 'window') || info.kind === 'handle') return next();
        return aroundStage({ ...info, about: info.kind === 'pipeline' ? { request, from, feature } : undefined }, next);
      });
    }
    return pipeline;
  }

  private async pass<T>(pipeline: Pipeline<any, unknown>, ask: object, work: () => T | Promise<T>, options: { signal?: AbortSignal; origin?: unknown } = {}): Promise<T> {
    const auth = this.auth;
    const context = {
      ...ask,
      // 단계가 물을 때의 사람이다. 앱을 켜는 중이면 로그인 단계가 기다린 뒤에 정해진다
      get person() {
        return auth.current().identity;
      },
    } as AppRequest;
    try {
      return (await pipeline.runOrThrow(context, { ...options, handle: work })) as T;
    } catch (error) {
      throw error instanceof DeniedError ? this.toError(context, error.denial) : error;
    }
  }

  private async needsOf(feature: Feature): Promise<string | null> {
    await this.entitlements.ready;
    const decision = this.entitlements.check(feature);
    return !decision.allowed && 'needs' in decision.denial ? decision.denial.needs : null;
  }
  private async refuse({ feature, room }: AppRequest, deny: (denial: Denial) => never, isMine: (denial: PlanDenial) => boolean): Promise<void> {
    if (feature === null && room === undefined) return;
    await this.entitlements.ready;
    const decisions: Decision[] = [...(feature === null ? [] : [this.entitlements.check(feature)]), ...(room ? [this.entitlements.checkRoom(room.limit, room.used)] : [])];
    for (const decision of decisions) if (!decision.allowed && isMine(decision.denial)) deny({ code: decision.denial.code, data: { ...decision.denial } });
  }

  /** 화면이 알아듣는 실패로 바꾼다. 요금제와 로그인에 막힌 것은 화면이 창으로 안내한다 */
  private toError({ feature, room, person }: AppRequest, { code, message, data }: Denial): Error {
    // 더한 단계가 막은 것. 까닭은 그 단계가 적는다
    if (message !== undefined) return new AppError('denied', message);
    const name = (data?.name as Feature | undefined) ?? feature ?? room?.limit;
    if (!name) return new AppError('denied', code);
    const title = nameOfFeature(name);
    if (code === POLICY_DENIED) return new AppError('denied', `${title}: 팀에서 쓰지 않기로 했습니다`);
    return new BlockedError({ name, title, needs: (data?.needs as string | null | undefined) ?? null, signedIn: person !== null });
  }
}
registerSingleton(IRequestPipeline, RequestPipelineService, [IAuthHostService, IEntitlementHostService, ITelemetryService]);
