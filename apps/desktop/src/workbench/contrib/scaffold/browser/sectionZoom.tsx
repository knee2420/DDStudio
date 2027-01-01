import { Pressable } from 'design-kit/core/inputs/pressable';
import { readHeadings } from 'scaffold-sync';
import { useEffect, useId, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ObservableValue } from '../../../../base/common/observable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { useModelText } from '../../../../editor/browser/useModelText';
import type { SectionZoom } from '../common/scaffold';

export const sectionZoom = new ObservableValue<SectionZoom | null>(null);

/** 한 절만 보이게 한다. 편집기의 DOM은 건드리지 않고, 나머지 블록을 가리는 규칙만 얹는다 */
export function SectionZoomBar({ model, view }: DocumentLayerProps) {
  const zoom = useObservable(sectionZoom);
  const text = useModelText(model);
  const scope = useId().replace(/[^\w-]/g, '');
  const [rows, setRows] = useState<{ from: number; to: number } | null>(null);
  const isOn = zoom?.uri === model.uri;
  const nth = isOn ? zoom.heading : -1;
  const headings = readHeadings(text);
  const heading = headings[nth];
  useEffect(() => {
    if (!isOn) return setRows(null);
    const root = view.element.querySelector('.bn-block-group');
    if (!root) return;
    const blocks = [...root.children];
    const starts = [...root.querySelectorAll(':scope > .bn-block-outer > .bn-block > [data-content-type="heading"]')].map((element) => blocks.findIndex((block) => block.contains(element)));
    const next = headings.findIndex(({ level }, index) => index > nth && level <= (heading?.level ?? 0));
    if (starts[nth] === undefined) return sectionZoom.set(null);
    setRows({ from: starts[nth], to: next < 0 ? blocks.length : (starts[next] ?? blocks.length) });
    // 제목은 글에서 읽으므로 글이 바뀔 때만 다시 센다
  }, [isOn, nth, text, view]);
  useEffect(() => {
    view.element.toggleAttribute('data-zoomed', isOn);
    if (isOn) view.element.dataset['zoomScope'] = scope;
    return () => void delete view.element.dataset['zoomScope'];
  }, [view, isOn, scope]);
  if (!isOn || !heading || !rows) return null;
  const trail = [heading];
  for (let parent = trail[0]!.parentId; parent !== null; parent = trail[0]!.parentId) trail.unshift(headings.find(({ id }) => id === parent)!);
  const block = `[data-zoom-scope="${scope}"] .bn-editor > .bn-block-group > .bn-block-outer`;
  return (
    <nav className="app-section-zoom" aria-label="보고 있는 절">
      <style>{`${block}:nth-child(-n+${rows.from}), ${block}:nth-child(n+${rows.to + 1}) { display: none; }`}</style>
      <Pressable variant="text" onClick={() => sectionZoom.set(null)}>{model.uri.split('/').at(-1)}</Pressable>
      {trail.map((each) => <span key={each.id}>/ {each === heading ? <strong>{each.title}</strong> : <Pressable variant="text" onClick={() => sectionZoom.set({ uri: model.uri, heading: headings.indexOf(each) })}>{each.title}</Pressable>}</span>)}
      <Pressable variant="text" data-end onClick={() => sectionZoom.set(null)}>전체 문서 보기</Pressable>
    </nav>
  );
}
