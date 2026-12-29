import type { Uri } from 'contracts';
import { templateOf } from 'template-engine';
import { onUnexpectedError } from '../../../../base/common/event';
import { baseName } from '../../../../base/common/path';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { ILibraryService, materialOf } from '../../../../workbench/contrib/library/common/library';
import { ITemplatesService } from '../../../../workbench/contrib/templates/common/templates';
import { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { IMaterialService, type ReadMaterial } from '../../../services/materials/common/materials';
import { IWritingGuides, type WritingGuide } from '../../../services/writingGuides/common/writingGuides';

const MAX_MATERIALS = 6;
const MAX_TEXT = 2500;

/** 서재에서 체크한 것과 문서의 틀 지침을 모아 준다 */
class WritingGuides implements IWritingGuides {
  constructor(
    private readonly library: ILibraryService,
    private readonly materials: IMaterialService,
    private readonly entitlements: IEntitlementService,
    private readonly templates: ITemplatesService,
    private readonly textFiles: ITextFileService,
  ) {}

  async of(uri: Uri): Promise<WritingGuide> {
    const included = await this.materialsOf(uri);
    const list = included.map((each) => ({ title: each.material.title, text: each.text }));
    const docText = this.textFiles.get(uri)?.text;
    if (docText && this.entitlements.has('templates')) {
      const stamp = templateOf(docText);
      const tpl = stamp ? this.templates.find(stamp.id) : undefined;
      if (tpl && (tpl.guide || tpl.criteria.length > 0)) {
        const parts = [
          tpl.guide,
          tpl.criteria.length > 0 ? `완료 기준:\n${tpl.criteria.map((c) => `- ${c}`).join('\n')}` : '',
        ].filter(Boolean);
        list.unshift({ title: `틀 지침: ${tpl.title}`, text: parts.join('\n\n').slice(0, MAX_TEXT) });
      }
    }
    return { title: baseName(uri).replace(/\.(md|outline)$/i, ''), materials: list };
  }
  async materialsOf(uri: Uri): Promise<ReadMaterial[]> {
    if (!this.entitlements.has('library')) return [];
    const included = this.library.all.get().filter((source) => source.uri === uri && source.included).slice(0, MAX_MATERIALS);
    const read = await Promise.all(
      included.map((source) =>
        this.materials
          .read(materialOf(source), MAX_TEXT)
          // 지운 파일이나 읽지 않은 웹 링크는 건너뛴다
          .catch((error: unknown) => { if (source.kind === 'file') onUnexpectedError(error); return null; }),
      ),
    );
    return read.filter((each) => each !== null);
  }
}
registerSingleton(IWritingGuides, WritingGuides, [ILibraryService, IMaterialService, IEntitlementService, ITemplatesService, ITextFileService]);
