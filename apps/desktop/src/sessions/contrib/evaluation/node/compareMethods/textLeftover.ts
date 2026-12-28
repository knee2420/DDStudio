import { FindOptions, type CompareItem } from 'contracts';
import { z } from 'zod';
import { baseName } from '../../../../../base/common/path';
import { findInDocument } from '../../../../../editor/common/findInDocument';
import { createLinkResolver } from '../../../../../editor/common/linkResolver';
import { extractorFor } from '../../../../../editor/common/textExtractors';
import { ISnapshotHostService } from '../../../../../platform/snapshots/common/snapshots';
import { IWorkspaceHostService } from '../../../../../platform/workspaces/common/workspaces';
import { registerCompareMethod } from '../../common/compareMethod';

registerCompareMethod({
  id: 'text.leftover',
  title: '남은 곳 세기',
  needs: ['고친 문서', '찾던 말'],
  counts: ['바뀜', '남음', '건너뜀', '깨진 링크'],
  show: 'list',
  refs: { kinds: ['document'], optional: false },
  options: FindOptions.partial({ replacement: true, matchCase: true, wholeWord: true, regex: true }).shape,
  async run(accessor, { refs, options }, call) {
    const snapshots = accessor.get(ISnapshotHostService);
    const find = z.object(FindOptions.shape).parse({ matchCase: false, wholeWord: false, regex: false, ...options });
    const { resolve } = createLinkResolver((await accessor.get(IWorkspaceHostService).require().files.listNames('', { recursive: true })).filter((entry) => entry.kind === 'file').map((entry) => entry.path));
    const brokenIn = (uri: string, text: string) => new Set((extractorFor(uri)?.(text).links ?? []).map((link) => link.target).filter((target) => resolve(target, uri) === null));
    const counts = { 바뀜: 0, 남음: 0, 건너뜀: 0, '깨진 링크': 0 };
    const items: CompareItem[] = [];
    for (const { id: uri } of refs) {
      const { content: after } = await snapshots.read(call.taskId, uri);
      const { content: before } = await snapshots.first(call.taskId, uri);
      const left = findInDocument(uri, after, find);
      counts.바뀜 += Math.max(0, findInDocument(uri, before, find).length - left.length);
      for (const hit of left) {
        const skipped = hit.group === 'skip';
        counts[skipped ? '건너뜀' : '남음'] += 1;
        items.push({ label: `${baseName(uri)} · ${hit.before.slice(-20)}${hit.text}${hit.after.slice(0, 20)}`, refs: [], target: hit.target, ok: skipped, note: hit.reason });
      }
      // 고치기 전부터 깨져 있던 것은 세지 않는다
      const known = brokenIn(uri, before);
      for (const link of brokenIn(uri, after)) {
        if (known.has(link)) continue;
        counts['깨진 링크'] += 1;
        items.push({ label: `${baseName(uri)} → ${link}`, refs: [], target: { uri, sourceId: null, snapshotId: null, anchor: { kind: 'quote', exact: link, prefix: '', suffix: '' }, label: baseName(uri) }, ok: false, note: '이은 문서가 없습니다' });
      }
    }
    return { counts, items };
  },
});
