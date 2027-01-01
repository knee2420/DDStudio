import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Textarea } from 'design-kit/core/inputs/textarea';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { useMemo, useState } from 'react';
import { resolveMerge } from '../apply/merge';
import type { MergeChoice, MergeRegion, MergeResult } from '../contract/types';
import { messagesFor, type Language, type Translate } from './messages';
import './review.css';

type Conflict = Extract<MergeRegion, { type: 'conflict' }>;

export interface MergeViewProps {
  merge: MergeResult;
  /** 두 쪽을 부르는 이름 */
  labels?: { local: string; external: string };
  /** 정할 때마다 부른다. 남은 충돌이 있거나 읽을 수 없는 결과면 null */
  onChange: (text: string | null) => void;
  language?: Language;
}

/** 두 쪽이 같은 곳을 고친 글을 충돌마다 골라 합친다 */
export function MergeView({ merge, labels, onChange, language = 'ko' }: MergeViewProps) {
  const t = useMemo(() => messagesFor(language), [language]);
  const [choices, setChoices] = useState<ReadonlyMap<string, MergeChoice>>(new Map());
  const names = labels ?? { local: t('merge.local'), external: t('merge.external') };
  const conflicts = merge.regions.filter((region) => region.type === 'conflict');
  const text = resolveMerge(merge, choices);
  const readable = text === null || merge.isValid(text);
  const left = conflicts.filter((region) => !choices.has(region.id)).length;

  const choose = (id: string, choice: MergeChoice) => {
    const next = new Map(choices).set(id, choice);
    setChoices(next);
    const result = resolveMerge(merge, next);
    onChange(result !== null && merge.isValid(result) ? result : null);
  };
  return (
    <section className="dd-vc-merge" data-dd-kit aria-label={merge.path}>
      <header className="dd-vc-toolbar">
        <strong className="dd-vc-path">{merge.path}</strong>
        <Badge variant={left ? 'warning' : 'success'}>{left ? t('merge.left', { total: conflicts.length, left }) : t('merge.done')}</Badge>
      </header>
      {!readable && <p className="dd-vc-warning" role="alert">{t('merge.unreadable')}</p>}
      {merge.regions.map((region, i) =>
        region.type === 'merged' ? <Unchanged key={i} lines={region.lines} t={t} /> : <ConflictRegion key={region.id} region={region} choice={choices.get(region.id)} onChoose={(choice) => choose(region.id, choice)} names={names} t={t} />,
      )}
      {text !== null && (
        <Disclosure summary={t('merge.result')}>
          <pre className="dd-vc-plain">{text}</pre>
        </Disclosure>
      )}
    </section>
  );
}

function Unchanged({ lines, t }: { lines: string[]; t: Translate }) {
  const [open, setOpen] = useState(lines.length <= 7);
  if (open) return <pre className="dd-vc-plain">{lines.join('\n')}</pre>;
  return (
    <>
      <pre className="dd-vc-plain">{lines.slice(0, 2).join('\n')}</pre>
      <Button className="dd-vc-fold" size="xs" variant="ghost" onClick={() => setOpen(true)}>{t('unfold', { count: lines.length - 4 })}</Button>
      <pre className="dd-vc-plain">{lines.slice(-2).join('\n')}</pre>
    </>
  );
}

function ConflictRegion({ region, choice, onChoose, names, t }: { region: Conflict; choice: MergeChoice | undefined; onChoose: (choice: MergeChoice) => void; names: { local: string; external: string }; t: Translate }) {
  const side = (name: 'local' | 'external' | 'base', label: string) => (
    <div className="dd-vc-side" data-side={name} data-chosen={choice === name || (choice === 'both' && name !== 'base') || undefined}>
      <Button size="xs" variant={choice === name ? 'primary' : 'outline'} aria-pressed={choice === name} onClick={() => onChoose(name)}>{t('merge.use', { name: label })}</Button>
      <pre className="dd-vc-plain">{region[name].join('\n') || <span className="dd-vc-muted">{t('merge.empty')}</span>}</pre>
    </div>
  );
  const written = typeof choice === 'object';
  return (
    <div className="dd-vc-conflict" role="group" aria-label={t('conflicts')}>
      {region.label && <strong>{region.label}</strong>}
      <div className="dd-vc-sides">
        {side('local', names.local)}
        {side('external', names.external)}
      </div>
      <Disclosure summary={t('merge.base')}>
        {side('base', t('merge.base'))}
      </Disclosure>
      <div className="dd-vc-decide">
        <Button size="xs" variant={choice === 'both' ? 'primary' : 'outline'} aria-pressed={choice === 'both'} onClick={() => onChoose('both')}>{t('merge.both')}</Button>
        <Button size="xs" variant={written ? 'primary' : 'outline'} aria-pressed={written} onClick={() => !written && onChoose({ text: (typeof choice === 'string' && choice !== 'both' ? region[choice] : [...region.local, ...region.external]).join('\n') })}>{t('merge.edit')}</Button>
      </div>
      {written && <Textarea aria-label={t('merge.edit')} value={choice.text} rows={Math.min(12, choice.text.split('\n').length + 1)} onChange={(event) => onChoose({ text: event.target.value })} />}
    </div>
  );
}
