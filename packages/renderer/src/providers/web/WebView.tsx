import { Button } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Toolbar } from 'design-kit/core/layout/toolbar';
import { AArrowDown, AArrowUp, ExternalLink, Images, Quote } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { QuoteFound, Region, RenderMarker, ViewProps } from '../../contract/types';
import { MarkerLayer } from '../../parts/MarkerLayer';
import { useMessages } from '../../parts/messages';
import '../../parts/parts.css';
import { createQuoteFinder, regionsOf } from './quotePlaces';
import { safePage } from './safePage';

const SIZES = [80, 90, 100, 115, 130, 150];
const around = (regions: readonly Region[]): Region => {
  const x = Math.min(...regions.map((one) => one.x));
  const y = Math.min(...regions.map((one) => one.y));
  return { x, y, width: Math.max(...regions.map((one) => one.x + one.width)) - x, height: Math.max(...regions.map((one) => one.y + one.height)) - y };
};
const NO_QUOTES: NonNullable<ViewProps['quotes']> = [];

/** 담아 둔 웹 페이지를 읽기 전용으로 보인다. 페이지는 가둔 iframe 안에 있고 표시는 그 위에 겹친다 */
export default function WebView({ source, markers, quotes = NO_QUOTES, onQuotesFound, target, activeMarker, onMarkerClick, onOpenLink, onPickText, onCite, onPageChange }: ViewProps) {
  const m = useMessages();
  const [images, setImages] = useState(false);
  const [size, setSize] = useState(100);
  const [height, setHeight] = useState(0);
  const [page, setPage] = useState<Document | null>(null);
  const [places, setPlaces] = useState<RenderMarker[]>([]);
  const [picked, setPicked] = useState<{ text: string; region: Region } | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const safe = useMemo(() => safePage(source.bytes, { images, url: source.url }), [source, images]);

  const handlers = useRef({ onOpenLink, onPickText, onPageChange, onQuotesFound });
  handlers.current = { onOpenLink, onPickText, onPageChange, onQuotesFound };

  const place = useCallback(() => {
    if (!page?.body) return;
    setHeight(page.documentElement.scrollHeight);
    const find = createQuoteFinder(page);
    const found: Record<string, QuoteFound> = {};
    const next: RenderMarker[] = [];
    for (const { quote, ...look } of quotes) {
      const result = find(quote);
      found[look.id] = result.found;
      if (result.range) regionsOf(result.range, page).forEach((region, index) => next.push({ ...look, id: `${look.id}#${index}`, group: look.id, page: 1, region }));
    }
    setPlaces(next);
    handlers.current.onQuotesFound?.(found);
  }, [page, quotes]);

  // 너비나 글자 크기가 바뀌면 줄이 바뀐다. 문장을 다시 찾아 짚는다
  useEffect(() => {
    if (!page?.body) return;
    page.documentElement.style.fontSize = `${size}%`;
    place();
    const observer = new ResizeObserver(place);
    observer.observe(page.body);
    return () => observer.disconnect();
  }, [page, size, place]);

  useEffect(() => {
    if (!page) return;
    const onClick = (event: MouseEvent) => {
      const href = (event.target as Element).closest?.('a[href]')?.getAttribute('href');
      if (href === undefined || href === null) return;
      event.preventDefault();
      if (href.startsWith('#')) return page.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView();
      const url = URL.parse(href, source.url);
      if (url && /^https?:$/.test(url.protocol)) handlers.current.onOpenLink?.(url.href);
    };
    const onPick = () => {
      const selection = page.getSelection();
      const text = selection?.toString().trim() ?? '';
      const regions = text ? regionsOf(selection!.getRangeAt(0), page) : [];
      if (regions.length === 0) return setPicked(null);
      const next = { text, region: around(regions) };
      setPicked(next);
      handlers.current.onPickText?.({ page: 1, ...next });
    };
    page.addEventListener('click', onClick);
    page.addEventListener('auxclick', onClick);
    page.addEventListener('pointerup', onPick);
    page.addEventListener('keyup', onPick);
    handlers.current.onPageChange?.(1, 1);
    return () => {
      page.removeEventListener('click', onClick);
      page.removeEventListener('auxclick', onClick);
      page.removeEventListener('pointerup', onPick);
      page.removeEventListener('keyup', onPick);
    };
  }, [page, source.url]);

  const ready = height > 0;
  useEffect(() => {
    if (!target || !page || !ready) return;
    const range = target.quote ? createQuoteFinder(page)(target.quote).range : null;
    const region = range ? around(regionsOf(range, page)) : target.region;
    const box = area.current!;
    if (region) box.scrollTo({ top: (region.y + region.height / 2) * frame.current!.offsetHeight - box.clientHeight / 2 });
  }, [target, page, ready]);

  const step = (by: number) => setSize(SIZES[Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(size) + by))]!);
  const host = source.url && URL.parse(source.url)?.host;
  return (
    <div className="renderer-pdf">
      <Toolbar variant="bar" className="renderer-toolbar" aria-label={m.toolbar}>
        <Toolbar.Item render={<Button size="sm" variant="ghost" aria-label={m.smallerText} title={m.smallerText} disabled={size === SIZES[0]} onClick={() => step(-1)} />}><AArrowDown size={16} /></Toolbar.Item>
        <Toolbar.Item render={<Button size="sm" variant="ghost" aria-label={m.largerText} title={m.largerText} disabled={size === SIZES.at(-1)} onClick={() => step(1)} />}><AArrowUp size={16} /></Toolbar.Item>
        {safe.hasImages && !images && <Toolbar.Item render={<Button size="sm" variant="ghost" title={m.imagesNote} onClick={() => setImages(true)} />}><Images size={16} /> {m.loadImages}</Toolbar.Item>}
        <span className="renderer-web-source" title={source.url}>{m.savedPage}{host && ` · ${host}`}</span>
        {source.url && onOpenLink && <Toolbar.Item render={<Button size="sm" variant="ghost" aria-label={m.openOriginal} title={m.openOriginal} onClick={() => onOpenLink(source.url!)} />}><ExternalLink size={16} /></Toolbar.Item>}
      </Toolbar>
      <div ref={area} className="renderer-web">
        <div className="renderer-web-page">
          {/* allow-scripts를 넣지 않는다. 같은 출처로 두는 것은 표시할 자리를 재기 위해서다 */}
          <iframe
            ref={frame}
            title={source.name}
            sandbox="allow-same-origin"
            referrerPolicy="no-referrer"
            srcDoc={safe.html}
            style={{ height: height || '100%' }}
            onLoad={(event) => {
              setPicked(null);
              setPage(event.currentTarget.contentDocument);
            }}
          />
          <MarkerLayer press={Pressable} markers={[...markers, ...places]} active={activeMarker} onClick={onMarkerClick} />
          {picked && onCite && (
            <div className="renderer-web-pick" style={{ left: `${picked.region.x * 100}%`, top: `${(picked.region.y + picked.region.height) * 100}%` }}>
              <Button size="sm" variant="primary" onClick={() => onCite({ quote: picked.text, parts: [] })}><Quote size={14} /> {m.cite}</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
