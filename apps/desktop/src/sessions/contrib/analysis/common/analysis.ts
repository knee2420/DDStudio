import { Mark, MarkSet, MarkSetId, SourceInfo, TaskId } from 'contracts';
import { z } from 'zod';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { defineRequest } from '../../../../platform/ipc/common/ipc';

/** 마킹 한 벌과, 그 벌로 읽은 자료 모두. 자료 여럿을 한눈에 볼 때 */
export const LoadMarkSets = defineRequest('workbench.marks.loadSets', { taskId: TaskId.nullable().default(null), markSetId: MarkSetId.nullable().default(null) }, { sets: z.array(z.object({ set: MarkSet, sources: z.array(SourceInfo), marks: z.array(Mark) })) });

export const ANALYSIS_PANEL = 'analysis';
/** 일 하나의 벌 모두를 문서 옆 탭으로 */
export const ShowAnalysis = defineCommand<{ taskId: TaskId }>('analysis.show');
