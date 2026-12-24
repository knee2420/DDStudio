import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel, ParsedInputOf } from '../../../../platform/ipc/common/ipc';
import { IEditorService } from '../../../services/editor/common/editorService';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { IReviewService } from '../../review/common/review';
import { AnswerEdit, ApplyEdit, ReadLive } from '../common/agentEdit';
import { toLiveSnapshot } from '../common/liveSnapshot';
import { mergeEdit, toSuggestions } from '../common/suggestions';

/** 본체가 시킨 고치기를 열린 문서에 넣는다. 고친 것은 모두 승인 대기로 간다 */
class AgentEdits extends Disposable {
  constructor(
    channel: IContractChannel,
    private readonly texts: ITextFileService,
    private readonly editors: IEditorService,
    private readonly reviews: IReviewService,
  ) {
    super();
    this.register(
      channel.on(ReadLive, ({ requestId, uri }) => {
        const model = texts.get(uri);
        void channel.call(AnswerEdit, { requestId, snapshot: model ? toLiveSnapshot(model, this.editors) : null }).catch(onUnexpectedError);
      }),
    );
    this.register(
      channel.on(ApplyEdit, (edit) => {
        const { requestId } = edit.request;
        void this.apply(edit)
          .then(
            (answer) => channel.call(AnswerEdit, { requestId, ...answer }),
            (error: unknown) => channel.call(AnswerEdit, { requestId, snapshot: null, error: AppError.from(error).toShape() }),
          )
          .catch(onUnexpectedError);
      }),
    );
  }

  private async apply({ request, base, after, keep, skipped }: ParsedInputOf<typeof ApplyEdit>) {
    const { uri, taskId, batchId, reason, operations, as, requestId } = request;
    // 닫힌 문서는 뒤에 탭으로 열어 둔다. 사람이 보던 자리는 뺏지 않는다
    await this.editors.open({ uri, sourceId: null, anchor: null }, { background: true, by: taskId });
    const reference = await this.texts.acquire(uri);
    try {
      const { model } = reference;
      const merged = as === 'suggestion' ? { text: model.text, suggestions: toSuggestions(uri, base, operations), lost: 0 } : mergeEdit(uri, base, model.text, after);
      const refs = operations.flatMap((operation) => (operation.op === 'addFootnote' ? [...(operation.claimId === null ? [] : [{ kind: 'claim' as const, id: operation.claimId }]), ...operation.markIds.map((id) => ({ kind: 'mark' as const, id }))] : []));
      const hunks = await this.reviews.propose({ uri, text: merged.text, taskId, batchId, reason, refs, suggestions: merged.suggestions, skipped, keep: keep && as === 'edit' && merged.suggestions.length === 0 });
      return { snapshot: toLiveSnapshot(model, this.editors), result: { requestId, hunks, suggested: as === 'suggestion' ? 0 : merged.suggestions.length + merged.lost } };
    } finally {
      reference.dispose();
    }
  }
}
windowContributions.register('agentEdits', AgentEdits, [IWorkbenchChannel, ITextFileService, IEditorService, IReviewService]);
