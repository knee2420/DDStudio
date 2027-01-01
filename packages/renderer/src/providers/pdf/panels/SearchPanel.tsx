import { Button } from 'design-kit/core/inputs/button';
import { Checkbox } from 'design-kit/core/inputs/checkbox';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { PdfCommands, PdfSearchMatch } from '../../../contract/pdf';
import { useMessages } from '../../../parts/messages';
import type { Run } from '../useSession';

const LIMIT = 300;
export interface SearchState {
  text: string;
  regex: boolean;
  matchCase: boolean;
  matches: PdfSearchMatch[] | null;
  more: boolean;
  active: number;
}
export const EMPTY_SEARCH: SearchState = { text: '', regex: false, matchCase: false, matches: null, more: false, active: -1 };

export function SearchPanel({ state, setState, run, show, editable }: { state: SearchState; setState: (next: SearchState) => void; run: Run; show: (match: PdfSearchMatch) => void; editable?: boolean }) {
  const m = useMessages();
  const { matches, active } = state;
  const activate = (next: SearchState, index: number) => {
    const match = next.matches?.[index];
    setState({ ...next, active: match ? index : -1 });
    if (match) show(match);
  };
  const search = async () => {
    if (!state.text.trim()) return setState({ ...state, matches: null, active: -1 });
    const { text, regex, matchCase } = state;
    const found = await run('search', { text, regex, matchCase, limit: LIMIT } satisfies PdfCommands['search']['input']);
    if (found) activate({ ...state, ...found }, 0);
  };
  const count = matches?.length ?? 0;
  const markAll = (kind: 'highlight' | 'redaction') => run('addMarks', { marks: matches!.map((match) => ({ kind, parts: match.parts })) });
  return (
    <>
      <form className="renderer-search" onSubmit={(event) => { event.preventDefault(); void search(); }}>
        <Input size="sm" autoFocus aria-label={m.searchText} placeholder={m.searchText} value={state.text} onValueChange={(text) => setState({ ...state, text })} />
        <div className="renderer-panel-tools">
          <label><Checkbox checked={state.matchCase} onCheckedChange={(matchCase) => setState({ ...state, matchCase })} /> {m.matchCase}</label>
          <label><Checkbox checked={state.regex} onCheckedChange={(regex) => setState({ ...state, regex })} /> {m.regex}</label>
          <Button type="submit" size="sm">{m.find}</Button>
        </div>
      </form>
      {matches && (
        <div className="renderer-panel-tools">
          <small role="status">{count === 0 ? m.noMatches : `${active + 1} / ${count}${state.more ? '+' : ''}`}</small>
          <Button size="sm" variant="ghost" aria-label={m.previousMatch} disabled={count === 0} onClick={() => activate(state, (active - 1 + count) % count)}><ChevronUp size={15} /></Button>
          <Button size="sm" variant="ghost" aria-label={m.nextMatch} disabled={count === 0} onClick={() => activate(state, (active + 1) % count)}><ChevronDown size={15} /></Button>
          {editable && count > 0 && (
            <>
              <Button size="sm" variant="ghost" onClick={() => void markAll('highlight')}>{m.highlightAll}</Button>
              <Button size="sm" variant="ghost" onClick={() => void markAll('redaction')}>{m.redactAll}</Button>
            </>
          )}
        </div>
      )}
      <ul className="renderer-list">
        {matches?.map((match, index) => (
          <li key={index}>
            <Pressable className="renderer-row" aria-current={index === active ? 'true' : undefined} onClick={() => activate(state, index)}>
              <span>{match.before}<mark>{match.text}</mark>{match.after}</span>
              <small>{match.page}</small>
            </Pressable>
          </li>
        ))}
      </ul>
    </>
  );
}
