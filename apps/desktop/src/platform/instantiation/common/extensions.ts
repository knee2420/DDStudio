import { describe, type ServiceDescriptor, type ServiceIdentifier, type ServicesOf } from './instantiation';

const descriptors = new Map<string, ServiceDescriptor<unknown>>();

/** 서비스를 등록한다. 파일을 불러오기만 하면 되고, 처음 쓸 때 만들어진다 */
export function registerSingleton<T, const Ids extends readonly ServiceIdentifier<any>[]>(
  id: ServiceIdentifier<T>,
  constructor: new (...services: ServicesOf<Ids>) => T,
  dependencies: Ids,
): void {
  if (descriptors.has(id.id)) throw new Error(`같은 서비스를 두 번 등록했습니다: ${id.id}`);
  descriptors.set(id.id, describe(constructor, dependencies));
}

export const getSingletonServices = (): ReadonlyMap<string, ServiceDescriptor<unknown>> => descriptors;
