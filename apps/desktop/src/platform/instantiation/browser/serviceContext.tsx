import { createContext, useContext, type ReactNode } from 'react';
import type { IInstantiationService, ServiceIdentifier } from '../common/instantiation';

const Context = createContext<IInstantiationService | null>(null);

export function ServiceProvider({ services, children }: { services: IInstantiationService; children: ReactNode }) {
  return <Context value={services}>{children}</Context>;
}

/** 화면 조각에서 서비스를 꺼낸다 */
export function useService<T>(id: ServiceIdentifier<T>): T {
  const services = useContext(Context);
  if (!services) throw new Error('ServiceProvider 안에서 쓰세요');
  return services.get(id);
}

/** 무엇을 꺼낼지 그릴 때 정해지는 곳에서만 쓴다 */
export function useServices(): IInstantiationService {
  const services = useContext(Context);
  if (!services) throw new Error('ServiceProvider 안에서 쓰세요');
  return services;
}
