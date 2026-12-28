import { Button } from 'design-kit/core/inputs/button';

/** 탭에 보일 것이 없을 때 */
export function TabMessage({ title, detail, action }: { title: string; detail?: string; action?: { label: string; run: () => void } }) {
  return (
    <div className="app-tab-message" role="alert">
      <strong>{title}</strong>
      {detail && <span>{detail}</span>}
      {action && <Button variant="outline" size="sm" onClick={action.run}>{action.label}</Button>}
    </div>
  );
}
