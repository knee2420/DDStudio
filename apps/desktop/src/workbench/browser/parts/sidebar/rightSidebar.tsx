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
    <div className="app-right">
      <div className="app-right-tabs" role="tablist" aria-label="오른쪽 칸">
        {views.map((view) => (
          <button key={view.id} type="button" role="tab" aria-selected={view === current} onClick={() => layout.showView(view.id)}>
            {view.title}
            {view.count && <ViewCount count={view.count} />}
          </button>
        ))}
      </div>
      <div className="app-right-body" role="tabpanel" aria-label={current.title}>
        <Profiler id={`workbench.right.${current.id}`} onRender={telemetry.onReactRender}>
          <View />
        </Profiler>
      </div>
    </div>
  );
}
