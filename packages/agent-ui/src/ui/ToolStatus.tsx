import { Badge } from 'design-kit/core/display/badge';
import { Spinner } from 'design-kit/core/display/spinner';
import type { ToolRecord } from '../headless/types';
import { useMessages } from './messages';

export function ToolStatus({ status }: { status: ToolRecord['status'] }) {
  const m = useMessages();
  if (status === 'running') return <Spinner size="sm" label={m.toolRunning} />;
  return <Badge variant={status === 'done' ? 'success' : 'danger'}>{status === 'done' ? m.toolDone : m.toolFailed}</Badge>;
}
