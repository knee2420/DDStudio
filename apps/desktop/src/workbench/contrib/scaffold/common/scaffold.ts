import { Uri } from 'contracts';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineRecords } from '../../../../platform/storage/common/records';

/** 아웃라인의 불릿 하나와 문서의 제목 하나가 같은 글을 쓴다 */
export const Mirror = z.object({
  mirrorId: z.string().min(1),
  outlineUri: Uri,
  nodeId: z.string().min(1),
  documentUri: Uri,
  /** 마지막으로 맞춘 글 */
  text: z.string(),
});
export type Mirror = z.infer<typeof Mirror>;
export const MirrorRecords = defineRecords('mirrors', Mirror);

export const SCAFFOLD_SIDE = 'scaffold';
/** 문서의 목차를 새 아웃라인으로, 아웃라인을 새 문서로. 보낸 뒤에도 제목은 함께 바뀐다 */
export const SendToOutline = defineCommand<void, { uri: Uri }>('scaffold.toOutline');
export const SendToDocument = defineCommand<void, { uri: Uri }>('scaffold.toDocument');

export const IMirrorsService = createServiceIdentifier<IMirrorsService>('mirrorsService');
export interface IMirrorsService {
  readonly all: IObservable<readonly Mirror[]>;
  add(mirrors: readonly Omit<Mirror, 'mirrorId'>[]): Promise<void>;
}
/** 보고 있는 절. 문서마다 하나 */
export interface SectionZoom {
  uri: Uri;
  /** 몇 번째 제목인지 */
  heading: number;
}
