import { Button } from 'design-kit/core/inputs/button';
import { Popover } from 'design-kit/core/overlays/popover';
import { ObservableValue } from '../../../../base/common/observable';
import { useObservable } from '../../../../base/browser/useObservable';
import { useService, useServices } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../../workbench/browser/icons';
import { getContextSources, IContextSourcesService, type ContextSource } from '../../../browser/contextSources';

/** 에이전트가 이 대화 내내 볼 것. 등록된 출처를 차례대로 보일 뿐, 무엇이 있는지는 모른다 */
export function ContextBar() {
  return <div className="app-context-bar" role="group" aria-label="에이전트가 볼 것">{getContextSources().map((source) => <SourceChip key={source.id} source={source} />)}</div>;
}

const STILL = new ObservableValue<unknown>(null);
function SourceChip({ source }: { source: ContextSource }) {
  const services = useServices();
  const contexts = useService(IContextSourcesService);
  useObservable(contexts.values);
  useObservable(source.changes?.(services) ?? STILL);
  const value: unknown = contexts.valueOf(source);
  const isInitial = contexts.isInitial(source);
  const isActive = source.isActive ? source.isActive(services, value) : !isInitial;
  const summary = source.summarize(services, value);
  const { title, detail, icon, Panel } = source;
  return (
    <Popover.Root>
      <Popover.Trigger render={<Button size="xs" variant="outline" className="app-context-chip" data-active={isActive || undefined} aria-label={`${title}: ${summary}`} title={detail} />}>
        <Icon name={icon} size={12} /><span>{summary}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" side="top">
          <Popover.Popup className="app-context-panel" data-source={source.id}>
            <Popover.Title>{title}</Popover.Title>
            <Popover.Description>{detail}</Popover.Description>
            <Panel value={value} onChange={(next) => contexts.set(source, next)} />
            {!isInitial && <Button size="xs" variant="ghost" onClick={() => contexts.set(source, source.initial)}>처음 값으로</Button>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
