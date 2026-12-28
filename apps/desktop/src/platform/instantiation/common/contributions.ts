import { onUnexpectedError } from '../../../base/common/event';
import { DisposableStore, type IDisposable } from '../../../base/common/lifecycle';
import { describe, type IInstantiationService, type ServiceDescriptor, type ServiceIdentifier, type ServicesOf } from './instantiation';

/** 앱이 켜질 때 스스로 시작하는 것. 기능 폴더마다 하나씩 둔다 */
export type Contribution = Partial<IDisposable> | object;

interface Entry {
  id: string;
  descriptor: ServiceDescriptor<Contribution>;
}

export interface ContributionRegistry {
  register<const Ids extends readonly ServiceIdentifier<any>[]>(id: string, constructor: new (...services: ServicesOf<Ids>) => Contribution, dependencies: Ids): void;
  /** 모두 만든다. 하나가 실패해도 나머지는 켠다 */
  start(services: IInstantiationService): IDisposable;
}

function createContributionRegistry(): ContributionRegistry {
  const entries: Entry[] = [];
  return {
    register(id, constructor, dependencies) {
      if (entries.some((entry) => entry.id === id)) throw new Error(`같은 기능을 두 번 등록했습니다: ${id}`);
      entries.push({ id, descriptor: describe(constructor, dependencies) });
    },
    start(services) {
      const store = new DisposableStore();
      for (const { id, descriptor } of entries) {
        try {
          const contribution = services.createInstance(descriptor);
          if ('dispose' in contribution && typeof contribution.dispose === 'function') store.add(contribution as IDisposable);
        } catch (error) {
          onUnexpectedError(new Error(`기능을 켜지 못했습니다: ${id}`, { cause: error }));
        }
      }
      return store;
    },
  };
}

/** 화면에서 시작하는 것 (`*.contribution.ts`) */
export const windowContributions = createContributionRegistry();
/** workbench 본체에서 시작하는 것 (`*.host.contribution.ts`) */
export const hostContributions = createContributionRegistry();
