import { useEffect, useMemo } from 'react';
import { setHighlight } from '../../../../base/browser/highlights';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { useAnchorPlaces } from '../../../../editor/browser/useAnchorRanges';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ProofDocument } from '../common/checks';
import { IProofingService } from './proofingService';

/** 고칠 곳에 밑줄을 긋는다. 밑줄을 누르면 오른쪽의 그 카드로 */
export function ProofLayer({ model, view }: DocumentLayerProps) {
  const proofing = useService(IProofingService);
  const commands = useService(ICommandService);
  const runs = useObservable(proofing.runs);
  const active = useObservable(proofing.active);
  const open = useMemo(() => runs.filter(({ uri }) => uri === model.uri).flatMap(({ findings }) => findings.filter(({ status }) => status === 'open')), [runs, model.uri]);
  const anchors = useMemo(() => open.map(({ anchor }) => anchor), [open]);
  const places = useAnchorPlaces(view, anchors);
  useEffect(() => {
    const own = {};
    const ranges = (isActive: boolean) => places.flatMap((place, index) => (place && (open[index]?.findingId === active) === isActive ? [place.range] : []));
    const shown = [setHighlight('app-proof', own, ranges(false)), setHighlight('app-proof-active', own, ranges(true))];
    return () => shown.forEach((each) => each.dispose());
  }, [places, open, active]);
  useEffect(() => {
    const { element } = view;
    const click = ({ clientX, clientY }: MouseEvent) => {
      const at = places.findIndex((place) => place && [...place.range.getClientRects()].some(({ left, right, top, bottom }) => clientX >= left && clientX <= right && clientY >= top && clientY <= bottom));
      const finding = open[at];
      if (!finding || !document.getSelection()?.isCollapsed) return;
      proofing.active.set(finding.findingId);
      commands.run(ProofDocument);
    };
    element.addEventListener('click', click);
    return () => element.removeEventListener('click', click);
  }, [view, places, open, proofing, commands]);
  return null;
}
