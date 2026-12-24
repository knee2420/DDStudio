import type { Uri } from 'contracts';
import type { IDisposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

/** 파일 이름 옆의 표시. 무엇을 뜻하는지는 낸 쪽만 안다 */
export interface FileDecoration {
  tone: 'success' | 'warning' | 'danger' | 'info';
  /** 줄 끝의 한 글자 */
  letter?: string;
  label: string;
  /** 줄 끝의 개수나 짧은 말 */
  badge?: string;
}
export type FileDecorations = ReadonlyMap<Uri, FileDecoration>;

/** 여러 기능이 낸 표시를 모은다. 파일 목록은 누가 냈는지 모른다 */
export const IDecorationsService = createServiceIdentifier<IDecorationsService>('decorationsService');
export interface IDecorationsService {
  readonly decorations: IObservable<FileDecorations>;
  /** 한 파일에 여럿이면 order가 큰 것의 색과 글자를 쓰고, 설명은 모두 잇는다 */
  addProvider(provider: IObservable<FileDecorations>, order: number): IDisposable;
}
