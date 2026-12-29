import type { Uri } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { baseName } from '../../../../base/common/path';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { ILibraryService, materialOf } from '../../../../workbench/contrib/library/common/library';
import { IMaterialService, type ReadMaterial } from '../../../services/materials/common/materials';
import { IWritingGuides, type WritingGuide } from '../../../services/writingGuides/common/writingGuides';

const MAX_MATERIALS = 6;
const MAX_TEXT = 2500;

/** 서재에서 체크한 것을 모아 준다 */
class WritingGuides implements IWritingGuides {
  constructor(private readonly library: ILibraryService, private readonly materials: IMaterialService, private readonly entitlements: IEntitlementService) {}

  async of(uri: Uri): Promise<WritingGuide> {
    const included = await this.materialsOf(uri);
    return { title: baseName(uri).replace(/\.(md|outline)$/i, ''), materials: included.map((each) => ({ title: each.material.title, text: each.text })) };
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
registerSingleton(IWritingGuides, WritingGuides, [ILibraryService, IMaterialService, IEntitlementService]);
