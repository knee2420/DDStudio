import { Badge } from 'design-kit/core/display/badge';
import { useMemo } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { useServices } from '../../../../platform/instantiation/browser/serviceContext';
import type { ViewDescriptor } from '../../../common/views';

export function useViewCount(count: NonNullable<ViewDescriptor['count']>): number {
  const services = useServices();
  return useObservable(useMemo(() => services.invoke(count), [services, count]));
}

export function ViewCount({ count }: { count: NonNullable<ViewDescriptor['count']> }) {
  const value = useViewCount(count);
  return value > 0 ? <Badge variant="accent">{value > 999 ? '999+' : value}</Badge> : null;
}
