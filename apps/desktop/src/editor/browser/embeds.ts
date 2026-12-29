import type { Uri } from 'contracts';
import type { ComponentType } from 'react';
import { extensionOf } from '../../base/common/path';

/** 글 안이나 미리보기 창에 보여 줄 파일 */
export interface EmbedProps {
  uri: Uri;
  /** `#` 뒤. 제목, `^이름`, 불릿의 id, `page=3` */
  part: string | null;
  /** `|` 뒤. 그림의 크기 */
  label: string | null;
  /** 링크에 올려서 뜬 창이면. 고치지 않는다 */
  isPreview: boolean;
}
const embeds = new Map<string, ComponentType<EmbedProps>>();

/** 파일 형식마다 글 안에서 보이는 모양. 없는 형식은 파일 카드로 보인다 */
export function registerEmbed(extensions: readonly string[], component: ComponentType<EmbedProps>): void {
  for (const extension of extensions) embeds.set(extension, component);
}
export const findEmbed = (uri: Uri): ComponentType<EmbedProps> | undefined => embeds.get(extensionOf(uri));

/** `page=2&height=400`처럼 적은 것. 그 모양이 아니면 비어 있다 */
export const partOptions = (part: string | null): Map<string, string> => new Map([...(part ?? '').matchAll(/(\w+)=([^&#]*)/g)].map((match) => [match[1]!, match[2]!]));
