import type { SourceId, Uri } from 'contracts';
import { freeName, joinPath } from '../../../../base/common/path';
import type { IFileHostService } from '../../../../platform/files/node/fileService';
import { AppError } from '../../../../platform/ipc/common/appError';
import type { ISourceHostService } from '../common/sourceHost';

/** 스크랩이 모이는 곳 */
export const SCRAP_FOLDER = '스크랩';

/** 보관해 둔 웹 사본을 내 문서 하나로 쓴다. 저절로 남기지 않는다 */
export async function writeScrap(sources: ISourceHostService, files: IFileHostService, sourceId: SourceId): Promise<Uri> {
  const { info, url, author } = await sources.get(sourceId);
  if (info.uri !== null) throw new AppError('invalid', '이미 작업 폴더에 있는 자료입니다');
  const { bytes } = await sources.bytes(sourceId);
  const title = info.title.replace(/[<>:"/\\|?*\u0000-\u001f#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || '스크랩';
  const properties = Object.entries({ title: info.title, source: url, author, fetched: info.fetchedAt === null ? null : new Date(info.fetchedAt).toISOString() }).flatMap(([name, value]) => (value ? [`${name}: ${JSON.stringify(value)}`] : []));
  const head = `---\n${properties.join('\n')}\n---\n\n# ${info.title}\n\n`;
  const existing = new Set((await files.listText(SCRAP_FOLDER).catch(() => [])).map((uri) => uri.toLowerCase()));
  const uri = joinPath(SCRAP_FOLDER, freeName(`${title}.md`, (name) => existing.has(joinPath(SCRAP_FOLDER, name).toLowerCase())));
  const body = info.format === 'text' ? new TextDecoder().decode(bytes) : `![[${(await files.saveAttachment(uri, info.title, bytes)).split('/').at(-1)}]]`;
  await files.write(uri, head + body + '\n', null);
  return uri;
}
