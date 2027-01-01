import { Pressable } from 'design-kit/core/inputs/pressable';
import type { Mark, MarkLabel, SourceInfo } from 'contracts';
import { useEffect, useState } from 'react';
import { onUnexpectedError } from '../../../../base/common/event';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { OutputOf } from '../../../../platform/ipc/common/ipc';
import { SourceChanged, ViewSource } from '../../../../workbench/contrib/sources/common/sources';
import { LoadMarkSets } from '../common/analysis';

type Loaded = OutputOf<typeof LoadMarkSets>['sets'];

/** 요청 하나로 읽은 자료 모두. 어디까지 읽었는지, 이름표마다 무엇을 짚었는지 */
export function AnalysisBoard({ params }: { params: Readonly<Record<string, unknown>> }) {
  const channel = useService(IWorkbenchChannel);
  const taskId = String(params['taskId']);
  const [sets, setSets] = useState<Loaded>([]);
  useEffect(() => {
    let left = false;
    const load = () => void channel.call(LoadMarkSets, { taskId }).then((loaded) => !left && setSets(loaded.sets), onUnexpectedError);
    load();
    const subscription = channel.on(SourceChanged, ({ what }) => what === 'marks' && load());
    return () => {
      left = true;
      subscription.dispose();
    };
  }, [channel, taskId]);
  if (sets.length === 0) return <p className="app-empty">이 일에서 마킹한 자료가 없습니다</p>;
  return <div className="app-analysis">{sets.map((loaded) => <SetBoard key={loaded.set.markSetId} {...loaded} />)}</div>;
}

function SetBoard({ set, sources, marks }: Loaded[number]) {
  return (
    <section aria-label={set.request}>
      <h2>{set.request}</h2>
      <ul className="app-analysis-sources">
        {sources.map((source) => {
          const read = new Set(set.readPages[source.sourceId]);
          return (
            <li key={source.sourceId}>
              <span>{source.title}</span>
              <span className="app-pages" role="img" aria-label={`${source.pages}쪽 가운데 ${read.size}쪽 읽음`}>
                {Array.from({ length: Math.min(source.pages, 400) }, (_, index) => <i key={index} data-read={read.has(index + 1) || undefined} data-marked={marks.some((mark) => mark.sourceId === source.sourceId && mark.anchor.kind === 'page' && mark.anchor.parts.some((part) => part.page === index + 1)) || undefined} />)}
              </span>
              <small>{read.size}/{source.pages}쪽</small>
            </li>
          );
        })}
      </ul>
      <div className="app-analysis-columns">
        {set.labels.map((label) => <Column key={label.id} label={label} marks={marks.filter((mark) => mark.labelId === label.id)} sources={sources} />)}
      </div>
    </section>
  );
}

function Column({ label, marks, sources }: { label: MarkLabel; marks: readonly Mark[]; sources: readonly SourceInfo[] }) {
  const commands = useService(ICommandService);
  const open = (mark: Mark) => {
    const source = sources.find((each) => each.sourceId === mark.sourceId);
    const uri = source?.uri ?? null;
    commands.run(ViewSource, { target: { uri, sourceId: uri === null ? mark.sourceId : null, snapshotId: null, anchor: mark.anchor, label: source?.title ?? '' } });
  };
  return (
    <section aria-label={label.name}>
      <h3 title={label.meaning}><i className="app-mark" data-tone={label.tone} data-shape={label.shape} /> {label.name} {marks.length}</h3>
      {marks.map((mark) => (
        <Pressable key={mark.markId} data-weight={mark.weight ?? undefined} onClick={() => open(mark)}>
          {mark.quote}
          {mark.reason && <small>{mark.reason}</small>}
          {mark.fields.some((field) => field.value !== null) && <small>{mark.fields.filter((field) => field.value !== null).map((field) => `${field.name} ${field.value}`).join(' · ')}</small>}
        </Pressable>
      ))}
    </section>
  );
}
