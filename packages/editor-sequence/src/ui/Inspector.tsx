import { Autocomplete } from 'design-kit/core/inputs/combobox';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Select } from 'design-kit/core/inputs/select';
import { ArrowLeftRight, TriangleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { flatten, formatArrow, oneLine } from '../core/read';
import type { Arrow, Decision, Item, Sequence, SequencePort } from '../core/types';
import type { Change } from '../core/compare';
import type { Version } from '../core/versions';
import { describeChange, isUnknown, withLabel } from './Canvas';

export interface History {
  /** 새것부터. 맨 앞이 지금 버전 */
  versions: Version[];
  /** 보고 있는 것 */
  at: number;
  /** 바로 앞 버전과 견줄 수 있는지 */
  canCompare: boolean;
  canRestore: boolean;
  /** 앞 버전과 달라졌고 아직 정하지 않은 것 */
  pending: Change[];
  /** 수락한 것 */
  settled: Change[];
  isComparing: boolean;
  onCompare: (isComparing: boolean) => void;
  onView: (at: number) => void;
  onStart: () => void;
  onReason: (reason: string) => void;
  /** null이면 수락을 무른다. 거절하면 앞 버전의 모습으로 돌아간다 */
  onDecide: (ids: string[] | 'all', decision: Decision | null) => void;
  /** 보고 있는 지난 버전으로 되돌린다 */
  onRestore: () => void;
}

export interface InspectorProps {
  port: SequencePort;
  sequence: Sequence;
  names: readonly string[];
  selected: Item[];
  onSelect: (ids: string[]) => void;
  onRemove: () => void;
  onReverse: () => void;
  history: History;
  onGroup: () => void;
  onUngroup: (item: Extract<Item, { kind: 'group' }>) => void;
}

/** 고른 것의 자세한 내용. 칸을 벗어날 때 저장한다 */
export function Inspector(props: InspectorProps) {
  const [item] = props.selected;
  return (
    <aside className="dd-seq-inspector" aria-label="자세히">
      {!item ? <Summary {...props} /> : props.selected.length > 1 ? <Many {...props} /> : <One {...props} item={item} />}
    </aside>
  );
}

function Summary({ sequence, names, onSelect, history }: InspectorProps) {
  const arrows = flatten(sequence.items).filter((item) => item.kind === 'arrow');
  const wrong = arrows.filter((arrow) => isUnknown(arrow.name, names));
  return (
    <>
      <h3>이 그림</h3>
      <p>
        세로줄 {sequence.lanes.length}개, 단계 {arrows.length}개
      </p>
      {wrong.length > 0 && (
        <>
          <h3>스펙에 없는 이름 {wrong.length}개</h3>
          {wrong.map((arrow) => (
            <button type="button" key={arrow.id} className="dd-seq-wrong" onClick={() => onSelect([arrow.id])}>
              <TriangleAlert size={12} /> {arrow.name}
            </button>
          ))}
        </>
      )}
      <Versions {...history} onSelect={onSelect} />
      <h3>쓰는 법</h3>
      <ul>
        <li>줄 사이에서 세로줄 위의 점을 다른 세로줄로 끌면 화살표가 생깁니다</li>
        <li>화살표를 위아래로 끌면 순서가, 옆으로 끌면 세로줄이 바뀝니다</li>
        <li>화살표 끝의 동그라미를 끌면 그쪽만 바뀝니다</li>
        <li>오른쪽 단추를 누르면 메뉴가 나옵니다 (R은 방향 뒤집기)</li>
        <li>두 번 누르면 이름을 고칩니다</li>
        <li>빈 곳을 끌면 상자에 걸린 것을 모두 고릅니다. Shift나 Ctrl을 누르면 더 고릅니다</li>
      </ul>
    </>
  );
}

const dateOf = (time?: number) => (time ? new Date(time).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }) : '');

function Versions(props: History & Pick<InspectorProps, 'onSelect'>) {
  const { versions, at, canCompare, pending, settled, isComparing, onCompare, onView, onStart, onReason, onDecide, onSelect } = props;
  const shown = versions[at];
  return (
    <>
      <h3>버전</h3>
      {versions.map((version, index) => (
        <button type="button" key={version.number} className="dd-seq-version" aria-pressed={index === at} onClick={() => onView(index)}>
          <strong>v{version.number}</strong> {index === 0 && '(지금) '}
          {version.reason} <small>{dateOf(version.createdAt)}</small>
        </button>
      ))}
      {at === 0 && shown.id && (
        <Field label={`v${shown.number}에서 바꾼 까닭`}>
          <Text key={shown.reason} label="바꾼 까닭" value={shown.reason} onSave={onReason} />
        </Field>
      )}
      {at === 0 && (
        <Button size="sm" variant="outline" title="지금 모습을 남기고 다음 버전을 시작합니다" onClick={onStart}>
          v{shown.number} 남기고 v{shown.number + 1} 시작
        </Button>
      )}
      {canCompare && (
        <label className="dd-seq-compare">
          <input type="checkbox" checked={isComparing} onChange={(event) => onCompare(event.target.checked)} />v{versions[at + 1].number}과 달라진 곳 보기 ({pending.length})
        </label>
      )}
      {canCompare && isComparing && (
        <>
          {at === 0 && pending.length > 1 && (
            <div className="dd-seq-buttons">
              <Button size="sm" variant="outline" onClick={() => onDecide('all', 'accepted')}>
                모두 수락
              </Button>
              <Button size="sm" variant="ghost" title="앞 버전의 모습으로 돌아갑니다. Ctrl+Z로 무를 수 있습니다" onClick={() => onDecide(pending.map((change) => change.id), 'rejected')}>
                모두 거절
              </Button>
            </div>
          )}
          {pending.map((change) => (
            <ChangeRow key={change.id} change={change} onSelect={onSelect}>
              {at === 0 && <Decide change={change} onDecide={onDecide} />}
            </ChangeRow>
          ))}
          {settled.length > 0 && (
            <details className="dd-seq-settled">
              <summary>수락한 것 {settled.length}개</summary>
              {settled.map((change) => (
                <ChangeRow key={change.id} change={change} onSelect={onSelect}>
                  <Button size="xs" variant="ghost" onClick={() => onDecide([change.id], null)}>
                    수락 취소
                  </Button>
                </ChangeRow>
              ))}
            </details>
          )}
        </>
      )}
    </>
  );
}

function ChangeRow({ change, onSelect, children }: { change: Change; onSelect: InspectorProps['onSelect']; children: ReactNode }) {
  const { kind, what, label, before, rowId } = change;
  return (
    <div className="dd-seq-change" data-kind={kind}>
      <button type="button" title={describeChange(change)} disabled={rowId === null} onClick={() => rowId && onSelect([rowId])}>
        {(kind === 'removed' || what.includes('이름')) && <del>{before?.label}</del>}
        {kind !== 'removed' && <strong>{label}</strong>}
        <span>{kind === 'new' ? '새로 넣음' : kind === 'removed' ? '뺌' : what.join(', ')}</span>
      </button>
      <div>{children}</div>
    </div>
  );
}

function Decide({ change, onDecide }: { change: Change; onDecide: History['onDecide'] }) {
  return (
    <>
      <Button size="xs" variant="outline" aria-label={`${change.label} 수락`} onClick={() => onDecide([change.id], 'accepted')}>
        수락
      </Button>
      <Button size="xs" variant="ghost" aria-label={`${change.label} 거절`} title="앞 버전의 모습으로 돌아갑니다" onClick={() => onDecide([change.id], 'rejected')}>
        거절
      </Button>
    </>
  );
}

function Many({ selected, history, onGroup, onRemove }: InspectorProps) {
  if (history.at > 0) return <h3>{selected.length}개 고름</h3>;
  return (
    <>
      <h3>{selected.length}개 고름</h3>
      <Button size="sm" onClick={onGroup}>
        묶기
      </Button>
      <Button size="sm" variant="ghost" onClick={onRemove}>
        지우기
      </Button>
    </>
  );
}

function One({ port, sequence, names, item, history, onGroup, onUngroup, onRemove, onReverse }: InspectorProps & { item: Item }) {
  const replace = (text: string) => port.apply([{ op: 'replace', id: item.id, text }]);
  const found = (change: Change) => change.rowId === item.id;
  const pending = history.pending.find(found);
  const compared = history.isComparing ? (pending ?? history.settled.find(found)) : undefined;
  const change = (arrow: Arrow, fields: Partial<Arrow>) => replace(formatArrow({ ...arrow, ...fields }));
  return (
    <fieldset className="dd-seq-one" disabled={history.at > 0}>
      {compared && (
        <Field label={compared.before ? `v${history.versions[history.at + 1].number}에서는` : `v${history.versions[history.at].number}에서 새로 넣음`}>
          {compared.before && (
            <div className="dd-seq-before">
              <strong>{compared.before.text}</strong>
              <p>{compared.before.note || '메모 없음'}</p>
            </div>
          )}
          {pending && history.at === 0 && (
            <div className="dd-seq-buttons">
              <Decide change={pending} onDecide={history.onDecide} />
            </div>
          )}
        </Field>
      )}
      <Field label="이름">
        <Text
          key={item.label}
          label="이름"
          value={item.label}
          onSave={(value) => (item.kind !== 'comment' || oneLine(value)) && replace(withLabel(item, oneLine(value)))}
        />
      </Field>
      {item.kind === 'arrow' && (
        <>
          <Field label="보내는 곳">
            <LaneSelect label="보내는 곳" sequence={sequence} value={item.from} onChange={(from) => change(item, { from })} />
          </Field>
          <Field label="받는 곳">
            <LaneSelect label="받는 곳" sequence={sequence} value={item.to} onChange={(to) => change(item, { to })} />
          </Field>
          <Field label="contract나 command">
            <NameInput key={item.name} value={item.name} names={names} onSave={(name) => change(item, { name })} />
            {isUnknown(item.name, names) && (
              <p className="dd-seq-warning">
                <TriangleAlert size={12} /> 스펙에 없는 이름입니다
              </p>
            )}
          </Field>
        </>
      )}
      <Field label="메모">
        <textarea
          key={item.note}
          aria-label="메모"
          rows={5}
          defaultValue={item.note}
          placeholder="실패하면, 지킬 것 등"
          onBlur={(event) => event.target.value !== item.note && port.apply([{ op: 'set_note', id: item.id, note: event.target.value || undefined }])}
        />
      </Field>
      {item.kind === 'arrow' && item.details.length > 0 && (
        <Field label="아래에 달린 줄 (아웃라인에서 고칩니다)">
          <ul>
            {item.details.map((text, index) => (
              <li key={index}>{text}</li>
            ))}
          </ul>
        </Field>
      )}
      <div className="dd-seq-buttons" hidden={history.at > 0}>
        {item.kind === 'arrow' && item.from !== item.to && (
          <Button size="sm" variant="outline" title="방향 뒤집기 (R)" onClick={onReverse}>
            <ArrowLeftRight size={14} /> 뒤집기
          </Button>
        )}
        {item.kind === 'group' ? (
          <Button size="sm" variant="outline" onClick={() => onUngroup(item)}>
            묶음 풀기
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={onGroup}>
            묶기
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onRemove}>
          지우기
        </Button>
      </div>
    </fieldset>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="dd-seq-field">
      <span>{label}</span>
      {children}
    </div>
  );
}

function Text({ label, value, onSave }: { label: string; value: string; onSave: (value: string) => void }) {
  return (
    <Input
      size="sm"
      aria-label={label}
      defaultValue={value}
      onBlur={(event) => event.target.value !== value && onSave(event.target.value)}
      onKeyDown={(event) => event.key === 'Enter' && !event.nativeEvent.isComposing && event.currentTarget.blur()}
    />
  );
}

function LaneSelect({ label, sequence, value, onChange }: { label: string; sequence: Sequence; value: string; onChange: (name: string) => void }) {
  return (
    <Select value={value} onValueChange={(next) => next && next !== value && onChange(next as string)}>
      <Select.Trigger aria-label={label}>
        <Select.Value />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner>
          <Select.Popup>
            <Select.List>
              {sequence.lanes.map(({ name }) => (
                <Select.Item key={name} value={name}>
                  {name}
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select>
  );
}

function NameInput({ value, names, onSave }: { value: string; names: readonly string[]; onSave: (name: string) => void }) {
  const [draft, setDraft] = useState(value);
  const save = (name: string) => name.trim() !== value && onSave(name);
  return (
    <Autocomplete
      items={names}
      value={draft}
      onValueChange={(next, details) => {
        setDraft(next);
        // 목록에서 고르면 바로 저장한다. 쳐 넣은 글은 칸을 벗어날 때 저장한다
        if (details.reason === 'item-press') save(next);
      }}
    >
      <Autocomplete.InputGroup className="dd-combobox-input-group">
        <Autocomplete.Input aria-label="contract나 command" placeholder="contract." spellCheck={false} onBlur={() => save(draft)} />
      </Autocomplete.InputGroup>
      <Autocomplete.Portal>
        <Autocomplete.Positioner>
          <Autocomplete.Popup>
            <Autocomplete.Empty>스펙에 없는 이름입니다</Autocomplete.Empty>
            <Autocomplete.List>
              {(name: string) => (
                <Autocomplete.Item key={name} value={name}>
                  {name}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete>
  );
}
