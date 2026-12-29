import type { Citation } from 'contracts';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { OpenLink } from '../../../common/links';
import { OpenDocument } from '../../../services/editor/common/editorService';

/** 원문을 가지고 있으면 글 옆에, 없으면 주소로 */
export function useOpenCitation(): (citation: Citation) => void {
  const commands = useService(ICommandService);
  return ({ uri, sourceId, url, doi }) => {
    if (uri !== null || sourceId !== null) commands.run(OpenDocument, { target: { uri, sourceId, anchor: null }, beside: true });
    else if (url || doi) commands.run(OpenLink, { url: url ?? `https://doi.org/${doi}` });
  };
}
