import { Disposable } from '../../../../base/common/lifecycle';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { isAppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IMarkHostService } from '../../../../workbench/contrib/marks/common/markHost';
import { ISourceHostService, type SourceRecord } from '../../../../workbench/contrib/sources/common/sourceHost';
import { LoadMarkSets } from '../common/analysis';

class AnalysisHost extends Disposable {
  constructor(channel: IWindowChannel, marks: IMarkHostService, sources: ISourceHostService) {
    super();
    /** 그사이 없앤 자료는 빼고 보인다 */
    const find = (sourceId: string): Promise<SourceRecord | null> =>
      sources.get(sourceId).catch((error: unknown) => {
        if (isAppError(error) && error.code === 'not_found') return null;
        throw error;
      });
    this.register(
      channel.handle(LoadMarkSets, async ({ taskId, markSetId }) => {
        const sets = markSetId !== null ? [await marks.getSet(markSetId)] : (await marks.sets()).filter((set) => taskId === null || set.taskId === taskId);
        return {
          sets: await Promise.all(
            sets.map(async (set) => ({
              set,
              sources: await sources.toInfos((await Promise.all(set.sourceIds.map(find))).filter((record) => record !== null)),
              marks: await marks.marksOf({ markSetId: set.markSetId }),
            })),
          ),
        };
      }),
    );
  }
}
hostContributions.register('analysis', AnalysisHost, [IWindowChannel, IMarkHostService, ISourceHostService]);
