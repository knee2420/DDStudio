import { siteOf } from 'web-crawler/crawl';
import { Disposable } from '../../../../base/common/lifecycle';
import { IBackgroundTasksHostService } from '../../../../platform/backgroundTasks/common/backgroundTasks';
import { IApprovalHostService } from '../../../../platform/agentTasks/common/agentTasks';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { INSIDE_GRANT, IWebCrawlerHostService, IWebEngine, PRESS_GRANT, TYPE_GRANT, type WebCapKind } from '../../../../platform/webCrawler/common/webCrawler';
import { AllowWebGrant, ListWebGrants, RevokeWebGrant, SignInForTask, SignOutOfWeb, WebGrantsChanged, WebQuestion, type WebGrant } from '../common/webCrawl';
import { crawlKinds } from './crawlKinds';
import './webTools';

const CAP_PREFIXES: Readonly<Record<WebCapKind, string>> = {
  inside: INSIDE_GRANT,
  press: PRESS_GRANT,
  type: TYPE_GRANT,
};

function normalizeSite(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new AppError('invalid', '웹 주소나 도메인을 적어 주세요');
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (URL.canParse(candidate)) {
    const site = siteOf(candidate);
    if (site) return site;
  }
  throw new AppError('invalid', `올바른 웹 주소가 아닙니다: ${trimmed}`);
}

class WebCrawlHost extends Disposable {
  constructor(channel: IWindowChannel, tasks: IBackgroundTasksHostService, web: IWebCrawlerHostService, engine: IWebEngine, approvals: IApprovalHostService) {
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
    this.register(
      channel.handle(ListWebGrants, async () => {
        const [read, caps, subjects] = await Promise.all([web.grants.always(), web.grants.listCaps(), approvals.alwaysGranted()]);
        const list: WebGrant[] = read.map(({ site, signedIn }) => ({ kind: 'read', site, signedIn }));
        const seen = new Set(list.map(({ kind, site, signedIn }) => `${kind}:${site}:${signedIn}`));
        const push = (kind: WebCapKind, site: string) => {
          const key = `${kind}:${site}:false`;
          if (!seen.has(key)) {
            seen.add(key);
            list.push({ kind, site, signedIn: false });
          }
        };
        for (const cap of caps) push(cap.kind, cap.site);
        for (const [kind, prefix] of Object.entries(CAP_PREFIXES) as [WebCapKind, string][]) {
          for (const subject of subjects) {
            if (subject.startsWith(prefix)) push(kind, subject.slice(prefix.length));
          }
        }
        return { grants: list };
      }),
    );
    this.register(
      channel.handle(AllowWebGrant, async ({ kind, site: raw }) => {
        const site = normalizeSite(raw);
        if (kind === 'read') await web.grants.add({ site, run: null, signedIn: false, grantedAt: Date.now() });
        else await web.grants.allowCap(kind, site);
        channel.notify(WebGrantsChanged, {});
        return {};
      }),
    );
    this.register(
      channel.handle(RevokeWebGrant, async ({ kind, site }) => {
        if (kind === 'read') await web.grants.removeRead(site);
        else {
          await web.grants.removeCap(kind, site);
          await approvals.revoke(CAP_PREFIXES[kind] + site);
        }
        channel.notify(WebGrantsChanged, {});
        return {};
      }),
    );
  }
}
hostContributions.register('webCrawl', WebCrawlHost, [IWindowChannel, IBackgroundTasksHostService, IWebCrawlerHostService, IWebEngine, IApprovalHostService]);
