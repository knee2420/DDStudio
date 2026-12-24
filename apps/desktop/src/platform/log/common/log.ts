import { createServiceIdentifier } from '../../instantiation/common/instantiation';

export const ILogService = createServiceIdentifier<ILogService>('logService');
export interface ILogService {
  info(message: string): void;
  warn(message: string, error?: unknown): void;
  error(message: string, error?: unknown): void;
}
