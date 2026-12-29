import { serveProcess } from 'process-host/worker';
import { withShape } from '../../ipc/node/workerError';
import { extractPage } from './extractPage';
import { fetchPage } from './fetchPage';

serveProcess(withShape({
  read: async ({ url }: { url: string }, { signal }) => extractPage(await fetchPage(url, signal)),
  extract: async ({ url, html }: { url: string; html: string }) => extractPage({ url, type: 'text/html', charset: 'utf-8', bytes: new TextEncoder().encode(html) }),
}));
