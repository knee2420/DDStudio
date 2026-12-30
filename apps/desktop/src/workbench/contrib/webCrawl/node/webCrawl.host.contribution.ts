import { Disposable } from '../../../../base/common/lifecycle';
import { IBackgroundTasksHostService } from '../../../../platform/backgroundTasks/common/backgroundTasks';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IWebCrawlerHostService, IWebEngine } from '../../../../platform/webCrawler/common/webCrawler';
import { ListWebGrants, RevokeWebGrant, SignInForTask, SignOutOfWeb, WebQuestion } from '../common/webCrawl';
import { crawlKinds } from './crawlKinds';
import './webTools';

class WebCrawlHost extends Disposable {
  constructor(channel: IWindowChannel, tasks: IBackgroundTasksHostService, web: IWebCrawlerHostService, engine: IWebEngine) {
    super();
    for (const kind of crawlKinds(web)) tasks.registerKind(kind);
    this.register(
      channel.handle(SignInForTask, async ({ jobId, itemId }) => {
        const item = tasks.get(jobId)?.items.find(({ id }) => id === itemId);
        const question = item?.status === 'asking' ? WebQuestion.safeParse(item.questionDetail).data : undefined;
        if (question?.kind !== 'login') throw new AppError('not_found', '이미 답했거나 끝난 물음입니다');
        await engine.signIn(question.url);
        return {};
      }),
    );
    this.register(channel.handle(SignOutOfWeb, async () => (await engine.signOut(), {})));
    this.register(channel.handle(ListWebGrants, async () => ({ grants: (await web.grants.always()).map(({ site, signedIn, grantedAt }) => ({ site, signedIn, grantedAt })) })));
    this.register(channel.handle(RevokeWebGrant, async ({ site }) => (await web.grants.remove(site), {})));
  }
}
hostContributions.register('webCrawl', WebCrawlHost, [IWindowChannel, IBackgroundTasksHostService, IWebCrawlerHostService, IWebEngine]);
