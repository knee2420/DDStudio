import { PageView } from '@embedpdf/react/page-view';
import { RenderLayer } from '@embedpdf/react/render';
import { usePageList } from '@embedpdf/react/runtime';
import { Button } from 'design-kit/core/inputs/button';
import { Checkbox } from 'design-kit/core/inputs/checkbox';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Toolbar } from 'design-kit/core/layout/toolbar';
import { ArrowDown, ArrowUp, FileInput, FileOutput, FilePlus, RotateCw, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ViewProps } from '../../../contract/types';
import { useMessages } from '../../../parts/messages';
import type { GoTo, Run } from '../useSession';

/** 화면에 들어온 쪽만 그린다 */
function Thumbnail({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setSeen(true), { rootMargin: '200px' });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className="renderer-thumb">{seen && children}</div>;
}

export function PagesPanel({ page, goTo, run, editable, onSave }: { page: number; goTo: GoTo; run: Run; editable?: boolean; onSave?: ViewProps['onSave'] }) {
  const m = useMessages();
  const pages = usePageList();
  // 쪽을 옮기거나 지워도 같은 쪽을 가리키게 번호 대신 문서 안 이름으로 기억한다
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const upload = useRef<HTMLInputElement>(null);
  const numbers = pages.flatMap((one, index) => (chosen.has(one.ref.objectNumber) ? [index + 1] : []));
  const targets = numbers.length > 0 ? numbers : [page];
  const [first, last] = [targets[0]!, targets.at(-1)!];
  const toggle = (id: number) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  };
  const tools = [
    { label: m.moveUp, icon: ArrowUp, disabled: first === 1, run: () => run('movePages', { pages: targets, before: first - 1 }) },
    { label: m.moveDown, icon: ArrowDown, disabled: last === pages.length, run: () => run('movePages', { pages: targets, ...(last + 2 <= pages.length ? { before: last + 2 } : {}) }) },
    { label: m.rotate, icon: RotateCw, run: () => run('rotatePages', { pages: targets, by: 90 }) },
    { label: m.insertBlank, icon: FilePlus, run: () => run('insertBlankPage', last < pages.length ? { before: last + 1 } : {}) },
    { label: m.insertPdf, icon: FileInput, run: () => upload.current?.click() },
    ...(onSave ? [{ label: m.extract, icon: FileOutput, run: () => run('extractPages', { pages: targets }).then((out) => out && onSave(out.bytes, { pages: targets })) }] : []),
    { label: m.deletePage, icon: Trash2, disabled: targets.length >= pages.length, run: () => run('deletePages', { pages: targets }).then((out) => out && setChosen(new Set())) },
  ];
  return (
    <>
      {editable && (
        <Toolbar variant="bar" className="renderer-panel-tools" aria-label={m.pageTools}>
          {tools.map(({ label, icon: Icon, disabled, run: act }) => (
            <Toolbar.Item key={label} render={<Button size="sm" variant="ghost" aria-label={label} title={label} disabled={disabled} onClick={() => void act()} />}><Icon size={15} /></Toolbar.Item>
          ))}
          <input
            ref={upload}
            type="file"
            accept=".pdf"
            hidden
            aria-label={m.insertPdf}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) await run('insertPdf', { bytes: new Uint8Array(await file.arrayBuffer()), ...(last < pages.length ? { before: last + 1 } : {}) });
            }}
          />
          <small>{m.chosenPages} {targets.join(', ')}</small>
        </Toolbar>
      )}
      <ol className="renderer-thumbs">
        {pages.map((one, index) => (
          <li key={one.ref.objectNumber} data-current={index + 1 === page}>
            <Pressable aria-label={`${index + 1}${m.pageUnit}`} aria-current={index + 1 === page ? 'page' : undefined} onClick={() => goTo({ page: index + 1 })}>
              <Thumbnail><PageView page={one.ref} width={120}><RenderLayer thumbnail /></PageView></Thumbnail>
            </Pressable>
            <label>
              {editable && <Checkbox checked={chosen.has(one.ref.objectNumber)} aria-label={`${index + 1}${m.pageUnit} ${m.choose}`} onCheckedChange={() => toggle(one.ref.objectNumber)} />}
              {index + 1}
            </label>
          </li>
        ))}
      </ol>
    </>
  );
}
