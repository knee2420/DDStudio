import type { CommentMaterial, Uri } from 'contracts';
import { baseName, parentOf } from '../../../../base/common/path';
import { readBlocks } from '../../../../editor/common/documentText';
import { isMarkdown, isOutline } from '../../../../editor/common/editorRegistry';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { isTextFile } from '../../../../platform/files/common/files';
import { ISourcesService, type SourceKey } from '../../../../workbench/contrib/sources/common/sources';
import { IDocumentIndex } from '../../../../workbench/services/files/common/documentIndex';
import { IFileService } from '../../../../workbench/services/files/common/fileService';
import { ISearchIndexService } from '../../../../workbench/services/searchIndex/common/searchIndex';
import { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { keywordsOf } from '../common/keywords';
import { IMaterialService, type ReadMaterial } from '../common/materials';

const MAX_TEXT = 6000;
const AROUND = 600;
const ofFile = (uri: Uri): CommentMaterial => ({ title: baseName(uri), quote: '', detail: parentOf(uri), uri, sourceId: null, url: null, anchor: null });

class MaterialService implements IMaterialService {
  constructor(
    private readonly index: ISearchIndexService,
    private readonly names: IDocumentIndex,
    private readonly files: IFileService,
    private readonly texts: ITextFileService,
    private readonly sources: ISourcesService,
  ) {}

  async find(question: string, { except, max, signal }: { except: Uri | null; max: number; signal?: AbortSignal }): Promise<ReadMaterial[]> {
    const words = keywordsOf(question);
    const found = await Promise.all(words.map((text) => this.index.search({ text, matchCase: false }, signal)));
    const scores = new Map<Uri, { score: number; word: string }>();
    found.forEach(({ groups }, index) => {
      for (const { uri } of groups) {
        if (uri === except) continue;
        const before = scores.get(uri);
        // 드문 말이 맞는 문서가 앞선다
        scores.set(uri, { score: (before?.score ?? 0) + 1 / Math.sqrt(groups.length), word: before?.word ?? words[index]! });
      }
    });
    const best = [...scores].sort(([, a], [, b]) => b.score - a.score).slice(0, max);
    const read = await Promise.all(best.map(([uri, { word }]) => this.textOf(uri).then((text) => ({ material: ofFile(uri), text: near(text, word) }), () => null)));
    return read.filter((each) => each !== null);
  }

  async read(material: CommentMaterial, max = MAX_TEXT): Promise<ReadMaterial> {
    if (material.quote.trim() !== '') return { material, text: material.quote };
    if (material.uri !== null) return { material, text: (await this.textOf(material.uri, max)).slice(0, max) };
    if (material.sourceId !== null) return { material, text: await this.convert({ uri: null, sourceId: material.sourceId }, max) };
    // 웹 링크는 주소만 알린다. 앱 안에서 연 페이지를 서재에 담으면 본문까지 읽는다
    if (material.url !== null) return { material, text: `웹 주소: ${material.url}` };
    throw new AppError('not_found', `읽을 수 없는 자료입니다: ${material.title}`);
  }

  async search(query: string): Promise<CommentMaterial[]> {
    return (await this.names.search(query)).slice(0, 8).map(({ uri }) => ofFile(uri));
  }

  private async textOf(uri: Uri, max = MAX_TEXT): Promise<string> {
    if (isMarkdown(uri) || isOutline(uri)) {
      const text = this.texts.get(uri)?.text ?? (await this.files.read(uri)).content;
      return isOutline(uri) ? readBlocks(uri, text).map((block) => block.text).join('\n') : text;
    }
    return isTextFile(uri) ? (await this.files.read(uri)).content : this.convert({ uri, sourceId: null }, max);
  }
  /** PDF나 워드처럼 본체가 글로 바꾸는 것 */
  private async convert(key: SourceKey, max: number): Promise<string> {
    const text = await this.sources.text(key, max);
    if (text.trim() === '') throw new AppError('invalid', '글이 없는 자료입니다');
    return text;
  }
}
/** 맞은 말의 둘레. 여러 곳이면 처음 셋 */
function near(text: string, word: string): string {
  const lower = text.toLowerCase();
  const parts: string[] = [];
  let from = 0;
  while (parts.length < 3) {
    const at = lower.indexOf(word.toLowerCase(), from);
    if (at < 0) break;
    parts.push(text.slice(Math.max(from, at - AROUND), at + AROUND));
    from = at + AROUND;
  }
  return parts.length === 0 ? text.slice(0, AROUND * 2) : parts.join('\n…\n');
}
registerSingleton(IMaterialService, MaterialService, [ISearchIndexService, IDocumentIndex, IFileService, ITextFileService, ISourcesService]);
