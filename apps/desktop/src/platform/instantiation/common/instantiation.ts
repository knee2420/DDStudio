import type { IDisposable } from '../../../base/common/lifecycle';

/** 서비스의 이름표. 쓰는 쪽은 이것과 인터페이스만 알고, 무엇이 구현하는지는 모른다 */
export interface ServiceIdentifier<T> {
  readonly id: string;
  /** 타입에만 있다 */
  readonly _type?: T;
}

export const createServiceIdentifier = <T>(id: string): ServiceIdentifier<T> => ({ id });

/** 이름표들이 가리키는 서비스들. 생성자의 인자와 맞는지 타입으로 검사한다 */
export type ServicesOf<Ids extends readonly ServiceIdentifier<unknown>[]> = {
  [K in keyof Ids]: Ids[K] extends ServiceIdentifier<infer T> ? T : never;
};

export interface ServicesAccessor {
  get<T>(id: ServiceIdentifier<T>): T;
}

/** 만드는 법. 무엇이 필요한지 이름표로 적는다 */
export interface ServiceDescriptor<T> {
  readonly create: (...services: never[]) => T;
  readonly dependencies: readonly ServiceIdentifier<unknown>[];
}

export function describe<T, const Ids extends readonly ServiceIdentifier<any>[]>(
  constructor: new (...services: ServicesOf<Ids>) => T,
  dependencies: Ids,
): ServiceDescriptor<T> {
  return { dependencies, create: (...services: never[]) => new constructor(...(services as unknown as ServicesOf<Ids>)) };
}

export const IInstantiationService = createServiceIdentifier<IInstantiationService>('instantiationService');
export interface IInstantiationService extends ServicesAccessor, IDisposable {
  /** 서비스가 아닌 것을 서비스를 넣어 만든다 */
  createInstance<T>(descriptor: ServiceDescriptor<T>): T;
  invoke<T>(work: (accessor: ServicesAccessor) => T): T;
}

const isDisposable = (value: unknown): value is IDisposable => typeof (value as IDisposable | null)?.dispose === 'function';

/**
 * 서비스를 처음 쓸 때 만들고, 하나만 둔다. 만든 순서의 거꾸로 치운다.
 * 넘겨받은 것(이미 만들어진 것)은 만든 쪽이 치운다.
 */
export class InstantiationService implements IInstantiationService {
  private readonly instances = new Map<string, unknown>();
  private readonly created: unknown[] = [];
  private readonly creating: string[] = [];
  private disposed = false;

  constructor(
    private readonly descriptors: ReadonlyMap<string, ServiceDescriptor<unknown>>,
    given: readonly (readonly [ServiceIdentifier<any>, unknown])[] = [],
  ) {
    this.instances.set(IInstantiationService.id, this);
    for (const [id, instance] of given) this.instances.set(id.id, instance);
  }

  get<T>(id: ServiceIdentifier<T>): T {
    if (this.instances.has(id.id)) return this.instances.get(id.id) as T;
    if (this.disposed) throw new Error(`앱을 닫는 중이라 서비스를 만들 수 없습니다: ${id.id}`);
    const descriptor = this.descriptors.get(id.id);
    if (!descriptor) throw new Error(`등록되지 않은 서비스입니다: ${[...this.creating, id.id].join(' → ')}`);
    if (this.creating.includes(id.id)) throw new Error(`서비스가 서로를 기다립니다: ${[...this.creating, id.id].join(' → ')}`);
    this.creating.push(id.id);
    try {
      const instance = this.createInstance(descriptor as ServiceDescriptor<T>);
      this.instances.set(id.id, instance);
      this.created.push(instance);
      return instance;
    } finally {
      this.creating.pop();
    }
  }

  createInstance<T>(descriptor: ServiceDescriptor<T>): T {
    const services = descriptor.dependencies.map((id) => this.get(id));
    return (descriptor.create as (...services: unknown[]) => T)(...services);
  }

  invoke<T>(work: (accessor: ServicesAccessor) => T): T {
    return work(this);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const instance of this.created.splice(0).reverse()) if (isDisposable(instance)) instance.dispose();
  }
}
