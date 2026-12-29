import 'walkthrough/styles.css';
import { useMemo } from 'react';
import { Walkthrough } from 'walkthrough';
import { useObservable } from '../../../../base/browser/useObservable';
import { ObservableValue } from '../../../../base/common/observable';
import { useServices } from '../../../../platform/instantiation/browser/serviceContext';
import { getWalkthroughs } from '../common/walkthroughs';

/** 지금 보는 안내의 id */
export const running = new ObservableValue<string | null>(null);

export function WalkthroughOverlay() {
  const services = useServices();
  const id = useObservable(running);
  const tour = useMemo(() => {
    const found = getWalkthroughs().find((each) => each.id === id);
    return found && { ...found, steps: found.steps.map(({ before, ...step }) => ({ ...step, ...(before && { before: () => before(services) }) })) };
  }, [id, services]);
  return tour ? <Walkthrough key={tour.id} tour={tour} onClose={() => running.set(null)} /> : null;
}
