import type { FileMark, Mark } from 'contracts';
import { createId } from '../../../../base/common/ids';
import { Disposable } from '../../../../base/common/lifecycle';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { ISourceHostService } from '../../sources/common/sourceHost';
import { IMarkHostService } from '../common/markHost';
import { ListFileMarks, MY_LABELS, MY_REQUEST, SaveLinks, SaveMarks } from '../common/marks';
import './markService';
import './markTools';

/** 사람이 짚는 벌. 자료마다 하나씩 있다 */
const mySetId = (sourceId: string) => `my_${sourceId}`;

class MarksHost extends Disposable {
  constructor(channel: IWindowChannel, marks: IMarkHostService, sources: ISourceHostService, entitlements: IEntitlementHostService) {
    super();
    this.register(
      channel.handle(SaveMarks, async ({ target, add, remove }) => {
        // 있던 마킹은 요금제가 내려가도 보고 지울 수 있다
        if (add.length > 0) entitlements.require('marks');
        const { info } = await sources.resolve(target);
        const { sourceId } = info;
        const markSetId = mySetId(sourceId);
        const wrong = add.find((mark) => !MY_LABELS.some((label) => label.id === mark.labelId));
        if (wrong) throw new AppError('invalid', `없는 이름표입니다: ${wrong.labelId}`);
        if (add.length > 0) await marks.putSet({ markSetId, taskId: 'user', request: MY_REQUEST, labels: [...MY_LABELS], sourceIds: [sourceId], readPages: {} });
        const added = add.map((mark): Mark => ({ ...mark, markId: createId('mark'), markSetId, sourceId, pieceIds: [], imageId: null, fields: [], weight: null, state: 'placed', agentId: null }));
        await marks.putMarks(added);
        const own = (await marks.getMarks(remove)).filter((mark) => mark.sourceId === sourceId);
        await marks.removeMarks(own.map((mark) => mark.markId));
        return { marks: added };
      }),
    );
    this.register(
      channel.handle(SaveLinks, async ({ links, remove }) => {
        await marks.putLinks(links);
        await marks.removeLinks(remove);
      }),
    );
    this.register(
      channel.handle(ListFileMarks, async () => {
        const counts = new Map<string, number>();
        for (const mark of await marks.marksOf({})) counts.set(mark.sourceId, (counts.get(mark.sourceId) ?? 0) + 1);
        const found = await Promise.all([...counts].map(([id, count]) => sources.get(id).then(({ info }): FileMark => ({ uri: info.uri, sourceId: info.sourceId, kind: 'marked', label: `마킹 ${count}곳`, count }), () => null)));
        return { marks: found.filter((mark) => mark !== null) };
      }),
    );
  }
}
hostContributions.register('marks', MarksHost, [IWindowChannel, IMarkHostService, ISourceHostService, IEntitlementHostService]);
