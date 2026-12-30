import './webCrawl.css';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { OpenLink } from '../../../common/links';
import { registerTaskListPart, registerTaskLook } from '../../../common/taskLooks';
import { WEB_CRAWL, WEB_PAGE } from '../common/webCrawl';
import { WebGrants } from './webGrants';
import { WebQuestionCard } from './webQuestion';

registerTaskLook({ kind: WEB_CRAWL, Question: WebQuestionCard });
registerTaskLook({
  kind: WEB_PAGE,
  open: {
    label: '원래 페이지 열기',
    useOpen() {
      const commands = useService(ICommandService);
      return ({ key }) => void commands.run(OpenLink, { url: key });
    },
  },
});
registerTaskListPart({ id: 'webGrants', order: 1, component: WebGrants });
