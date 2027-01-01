import { Emitter, type Event } from '../../../base/common/event';
import { toDisposable, type IDisposable } from '../../../base/common/lifecycle';
import { BlockedError, IEntitlementService } from '../../entitlement/common/entitlement';
import type { Feature } from '../../entitlement/common/features';
import { AppError } from '../../ipc/common/appError';
import { registerSingleton } from '../../instantiation/common/extensions';
import { INotificationService } from '../../notification/common/notification';
import { ITelemetryService } from '../../telemetry/common/telemetry';
import { createServiceIdentifier, IInstantiationService, type ServicesAccessor } from '../../instantiation/common/instantiation';

/**
 * command를 가리키는 이름표. 부르는 쪽은 이것만 알면 되고, 어느 기능이 맡는지는 모른다.
 * 이름은 스펙 문서의 이름에서 `command.`을 뺀 것이다.
 */
export interface CommandRef<Input = void, Output = void> {
  readonly id: string;
  readonly _types?: (input: Input) => Output;
}
export const defineCommand = <Input = void, Output = void>(id: string): CommandRef<Input, Output> => ({ id });

export type CommandHandler<Input, Output> = (accessor: ServicesAccessor, input: Input) => Output | Promise<Output>;

class CommandRegistry {
  private readonly handlers = new Map<string, { handler: CommandHandler<any, any>; feature: Feature | undefined }>();
  private readonly changed = new Emitter<void>();
  readonly onDidChange: Event<void> = this.changed.event;

  register<Input, Output>(command: CommandRef<Input, Output>, handler: CommandHandler<Input, Output>, feature?: Feature): IDisposable {
    if (this.handlers.has(command.id)) throw new Error(`이미 있는 command입니다: ${command.id}`);
    this.handlers.set(command.id, { handler, feature });
    this.changed.fire();
    return toDisposable(() => {
      this.handlers.delete(command.id);
      this.changed.fire();
    });
  }

  get(id: string): { handler: CommandHandler<any, any>; feature: Feature | undefined } | undefined {
    return this.handlers.get(id);
  }
}
export const commandRegistry = new CommandRegistry();

export const ICommandService = createServiceIdentifier<ICommandService>('commandService');
export interface ICommandService {
  execute<Input, Output>(command: CommandRef<Input, Output>, ...input: Input extends void ? [] : [input: Input]): Promise<Output>;
  /** 이름만 알 때. 메뉴와 단축키가 쓴다 */
  executeById(id: string, input?: unknown): Promise<unknown>;
  /** 단추처럼 답을 기다리지 않는 곳에서 부른다. 실패하면 화면에 알린다 */
  run<Input, Output>(command: CommandRef<Input, Output>, ...input: Input extends void ? [] : [input: Input]): void;
  runById(id: string, input?: unknown): void;
}

class CommandService implements ICommandService {
  constructor(
    private readonly services: IInstantiationService,
    private readonly notifications: INotificationService,
    private readonly telemetry: ITelemetryService,
    private readonly entitlements: IEntitlementService,
  ) {}

  run<Input, Output>(command: CommandRef<Input, Output>, ...[input]: Input extends void ? [] : [input: Input]): void {
    this.runById(command.id, input);
  }
  runById(id: string, input?: unknown): void {
    this.executeById(id, input).catch((error: unknown) => {
      // 요금제에 막힌 것은 창으로 이미 안내했다
      if (!(error instanceof BlockedError)) this.notifications.error(error);
    });
  }

  execute<Input, Output>(command: CommandRef<Input, Output>, ...[input]: Input extends void ? [] : [input: Input]): Promise<Output> {
    return this.executeById(command.id, input) as Promise<Output>;
  }

  async executeById(id: string, input?: unknown): Promise<unknown> {
    const found = commandRegistry.get(id);
    if (!found) throw new AppError('not_found', `없는 command입니다: ${id}`);
    const { handler, feature } = found;
    if (feature) {
      // 막힌 것도 누른 것이다. 고장이 아니므로 실패로 남기지 않는다
      if (!this.entitlements.has(feature)) this.telemetry.start(`commands.${id}`, { attributes: { stopped: feature } }).end();
      // 여기서는 안내만 한다. 정말로 막는 것은 본체의 통로(IRequestPipeline)다
      this.entitlements.require(feature);
    }
    return this.telemetry.measure(`commands.${id}`, () => this.services.invoke((accessor) => handler(accessor, input)));
  }
}
registerSingleton(ICommandService, CommandService, [IInstantiationService, INotificationService, ITelemetryService, IEntitlementService]);
