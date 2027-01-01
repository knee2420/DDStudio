import { Tabs } from 'design-kit/core/layout/tabs';
import { Profiler } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { getViews } from '../../../common/views';
import { ILayoutService } from '../../layout';
import { ViewCount } from './viewCount';

/** 오른쪽 칸. 화면이 여럿이면 위에서 고른다 */
export function RightSidebar() {
  const layout = useService(ILayoutService);
  const telemetry = useService(ITelemetryService);
  const { rightView } = useObservable(layout.panels);
  const views = getViews('right');
  const current = views.find((view) => view.id === rightView) ?? views[0];
  if (!current) return null;
  const View = current.component;
  return (
    <Tabs className="app-right" value={current.id} onValueChange={(id: string) => layout.showView(id)}>
      <Tabs.List size="sm" className="app-right-tabs" aria-label="오른쪽 칸">
        {views.map((view) => (
          <Tabs.Tab key={view.id} value={view.id}>
            {view.title}
            {view.count && <ViewCount count={view.count} />}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      <Tabs.Panel key={current.id} value={current.id} className="app-right-body">
        <Profiler id={`workbench.right.${current.id}`} onRender={telemetry.onReactRender}>
          <View />
        </Profiler>
      </Tabs.Panel>
    </Tabs>
  );
}
