import { Button } from 'design-kit/core/inputs/button';
import { Checkbox } from 'design-kit/core/inputs/checkbox';
import { Autocomplete } from 'design-kit/core/inputs/combobox';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Select } from 'design-kit/core/inputs/select';
import { Textarea } from 'design-kit/core/inputs/textarea';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { ArrowLeft, ArrowLeftRight, ArrowRight, ExternalLink, TriangleAlert } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { pointCall, writeLines, type Caller, type CallInfo } from '../core/calls';
import { insertAt } from '../core/edit';
import { flatten, formatArrow, oneLine, USES } from '../core/read';
import type { Arrow, Call, Decision, Item, LibraryFile, LibraryPort, Line, Sequence, SequencePort } from '../core/types';
import type { Change, Detail } from '../core/compare';
import type { Version } from '../core/versions';
import { troubleOf } from './CallView';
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
  /** 다른 그림과 잇지 않았으면 null */
  library: LibraryPort | null;
  calls: ReadonlyMap<string, CallInfo>;
  /** 이 그림을 부르는 곳 */
  callers: readonly Caller[];
  /** 부를 수 있는 다른 그림 */
  callable: readonly LibraryFile[];
  onToggleCall: (id: string) => void;
  onOpenCall: (id: string) => void;
  onSelect: (ids: string[]) => void;
  /** 목록에서 가리킨 줄을 그림에서 밝힌다 */
  onPoint: (id: string | null) => void;
  /** 목록을 어디까지 내려 보았는지. 단계를 보고 돌아왔을 때 이어서 본다 */
  listScroll: RefObject<number>;
  onRemove: () => void;
  onReverse: () => void;
  history: History;
  onGroup: () => void;
  onUngroup: (item: Extract<Item, { kind: 'group' }>) => void;
}

/** 고른 것의 자세한 내용. 칸을 벗어날 때 저장한다 */
export function Inspector(props: InspectorProps) {
  const { listScroll, onSelect } = props;
  const [item] = props.selected;
  const panel = useRef<HTMLElement>(null);
  const isList = !item;
  useLayoutEffect(() => {
    if (isList) panel.current!.scrollTop = listScroll.current;
  }, [isList, listScroll]);
  return (
    <aside ref={panel} className="dd-seq-inspector" aria-label="자세히" onScroll={(event) => isList && (listScroll.current = event.currentTarget.scrollTop)}>
      {!isList && (
        <Button className="dd-seq-back" size="sm" variant="ghost" title="버전과 고친 곳 목록으로 (Esc)" onClick={() => onSelect([])}>
          <ArrowLeft size={14} /> 목록으로
        </Button>
      )}
      {!item ? <Summary {...props} /> : props.selected.length > 1 ? <Many {...props} /> : <One {...props} item={item} />}
    </aside>
  );
}

function Summary(props: InspectorProps) {
  const { sequence, names, calls, library, onSelect, onPoint, history } = props;
  const troubled = flatten(sequence.items).flatMap((item) => {
    const trouble = item.kind === 'call' && library ? troubleOf(calls.get(item.id)) : null;
    return trouble ? [{ item, trouble }] : [];
  });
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
            <Pressable key={arrow.id} className="dd-seq-wrong" onClick={() => onSelect([arrow.id])}>
              <TriangleAlert size={12} /> {arrow.name}
            </Pressable>
          ))}
        </>
      )}
      {troubled.length > 0 && (
        <>
          <h3>손볼 부르기 {troubled.length}개</h3>
          {troubled.map(({ item, trouble }) => (
            <Pressable key={item.id} className="dd-seq-wrong" data-plain title={trouble} onClick={() => onSelect([item.id])}>
              <TriangleAlert size={12} /> {item.label} : {trouble}
            </Pressable>
          ))}
        </>
      )}
      {library && <Uses {...props} library={library} />}
      <Versions {...history} onSelect={onSelect} onPoint={onPoint} />
      <h3>쓰는 법</h3>
      <ul>
        <li>줄 사이에서 세로줄 위의 점을 다른 세로줄로 끌면 화살표가 생깁니다</li>
        <li>줄 사이의 왼쪽 단추로 단계나 메모를 끼웁니다</li>
        {library && <li>「부르기」로 다른 그림에 적은 흐름을 불러 씁니다. 두 번 누르면 원문이 열립니다</li>}
        <li>묶음 이름을 「반복 : 끝나는 조건」이나 「고르기 : 고르는 기준」으로 적으면 그 모양으로 바뀝니다</li>
        <li>화살표를 위아래로 끌면 순서가, 옆으로 끌면 세로줄이 바뀝니다</li>
        <li>화살표 끝의 동그라미를 끌면 그쪽만 바뀝니다</li>
        <li>오른쪽 단추를 누르면 메뉴가 나옵니다 (R은 방향 뒤집기)</li>
        <li>두 번 누르면 이름을 고칩니다</li>
        <li>빈 곳을 끌면 상자에 걸린 것을 모두 고릅니다. Shift나 Ctrl을 누르면 더 고릅니다</li>
      </ul>
    </>
  );
}

const USE_FIELDS: [Line['field'], string][] = [
  ['give', '주는 것'],
  ['take', '받는 것'],
];
const textOf = (lines: readonly Line[], field: Line['field'], between = ', ') => lines.filter((line) => line.field === field).map((line) => line.text).join(between);

/** 이 그림이 공통 원문이면, 부르는 법과 부르는 곳 */
function Uses({ port, sequence, callers, library, history }: InspectorProps & { library: LibraryPort }) {
  const { uses } = sequence;
  const start = !uses && history.at === 0 && (
    <Button
      size="sm"
      variant="outline"
      title="「부르는 법」을 적어 다른 그림이 이 흐름을 불러 쓰게 합니다"
      onClick={() => port.apply([insertAt({ parentId: '', afterId: sequence.stepsId }, [{ text: USES, children: [{ text: '주는 것 :' }, { text: '받는 것 :' }] }])])}
    >
      공통 원문으로 만들기
    </Button>
  );
  if (!uses && callers.length === 0) return start;
  return (
    <>
      <h3>부르는 법</h3>
      {uses ? (
        <fieldset className="dd-seq-one" disabled={history.at > 0}>
          {USE_FIELDS.map(([field, name]) => (
            <Field key={field} label={name}>
              <Text key={textOf(uses.lines, field)} label={name} value={textOf(uses.lines, field)} onSave={(value) => port.apply(writeLines(uses, field, [value]))} />
            </Field>
          ))}
        </fieldset>
      ) : (
        <>
          <p>적혀 있지 않습니다. 다른 그림이 새로 부를 수 없습니다</p>
          {start}
        </>
      )}
      <h3>쓰이는 곳 {callers.length}</h3>
      {callers.length === 0 && <p>아직 없습니다</p>}
      {callers.map(({ file, call, isDrifted }) => (
        <Pressable key={`${file.id}:${call.id}`} className="dd-seq-version" title={file.folder} onClick={() => library.open(file.id, { rowId: call.id })}>
          <strong>{file.name}</strong> {isDrifted && <small className="dd-seq-drifted">맞춰야 함</small>}
        </Pressable>
      ))}
    </>
  );
}

const dateOf = (time?: number) => (time ? new Date(time).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }) : '');

function Versions(props: History & Pick<InspectorProps, 'onSelect' | 'onPoint'>) {
  const { versions, at, canCompare, pending, settled, isComparing, onCompare, onView, onStart, onReason, onDecide, onSelect, onPoint } = props;
  const shown = versions[at];
  return (
    <>
      <h3>버전</h3>
      {versions.map((version, index) => (
        <Pressable key={version.number} className="dd-seq-version" aria-pressed={index === at} disabled={index > 0 && !version.roots} title={index > 0 && !version.roots ? '적힌 것이 모자라 그때의 모습을 되살릴 수 없습니다' : undefined} onClick={() => onView(index)}>
          <strong>v{version.number}</strong> {index === 0 && '(지금) '}
          {version.reason} <small>{dateOf(version.createdAt)}</small>
        </Pressable>
      ))}
      {at === 0 && shown.id && (
        <Field label={`v${shown.number}에서 바꾼 까닭`}>
          <Text key={shown.reason} label="바꾼 까닭" value={shown.reason} onSave={onReason} />
        </Field>
      )}
      {at === 0 && props.canRestore && (
        <Button size="sm" variant="outline" title="바뀐 것을 history에 패치 노트로 적고 다음 버전을 시작합니다" onClick={onStart}>
          v{shown.number} 남기고 v{shown.number + 1} 시작
        </Button>
      )}
      {canCompare && (
        <label className="dd-seq-compare">
          <Checkbox checked={isComparing} onCheckedChange={(next) => onCompare(next)} />v{versions[at + 1].number}과 달라진 곳 보기 ({pending.length})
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
            <ChangeRow key={change.id} change={change} onSelect={onSelect} onPoint={onPoint}>
              {at === 0 && <Decide change={change} onDecide={onDecide} />}
            </ChangeRow>
          ))}
          {settled.length > 0 && (
            <Disclosure className="dd-seq-settled" summary={`수락한 것 ${settled.length}개`}>
              {settled.map((change) => (
                <ChangeRow key={change.id} change={change} onSelect={onSelect} onPoint={onPoint}>
                  <Button size="xs" variant="ghost" onClick={() => onDecide([change.id], null)}>
                    수락 취소
                  </Button>
                </ChangeRow>
              ))}
            </Disclosure>
          )}
        </>
      )}
    </>
  );
}

function ChangeRow({ change, onSelect, onPoint, children }: { change: Change; children: ReactNode } & Pick<InspectorProps, 'onSelect' | 'onPoint'>) {
  const { kind, details, label, rowId } = change;
  const name = details.find(({ field }) => field === '이름');
  // 누르거나 정해서 이 줄이 사라지면 마우스가 나갔다는 알림이 오지 않는다
  useEffect(() => () => onPoint(null), [onPoint]);
  return (
    <div className="dd-seq-change" data-kind={kind} onPointerEnter={() => onPoint(rowId)} onPointerLeave={() => onPoint(null)} onFocus={() => onPoint(rowId)} onBlur={() => onPoint(null)}>
      <Pressable title={describeChange(change)} disabled={rowId === null} onClick={() => rowId && onSelect([rowId])}>
        {kind === 'removed' && <del>{label}</del>}
        {name && <del>{name.from || '이름 없음'}</del>}
        {kind !== 'removed' && <strong>{label}</strong>}
        {(kind === 'new' || kind === 'removed') && <span>{kind === 'new' ? '새로 넣음' : '뺌'}</span>}
        {details.map((detail) => detail !== name && <DetailLine key={detail.field} {...detail} isShort={detail.field === '메모'} />)}
      </Pressable>
      <div>{children}</div>
    </div>
  );
}

/** 무엇이 무엇으로 바뀌었는지 한 줄 */
function DetailLine({ field, from, to, isShort = false }: Detail & { isShort?: boolean }) {
  if (isShort) return <span>{field} 고침</span>;
  return (
    <span>
      {field} : <del>{from || '없음'}</del> <ArrowRight size={11} aria-label="에서" /> {to || '없음'}
    </span>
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

function One(props: InspectorProps & { item: Item }) {
  const { port, sequence, names, item, history, onGroup, onUngroup, onRemove, onReverse } = props;
  const replace = (text: string) => port.apply([{ op: 'replace', id: item.id, text }]);
  const found = (change: Change) => change.rowId === item.id;
  const changed = history.isComparing ? [...history.pending, ...history.settled].filter(found) : [];
  const change = (arrow: Arrow, fields: Partial<Arrow>) => replace(formatArrow({ ...arrow, ...fields }));
  return (
    <>
      <fieldset className="dd-seq-one" disabled={history.at > 0}>
        {changed.map((compared) => (
          <Field key={compared.id} label={compared.kind === 'new' ? `v${history.versions[history.at].number}에서 새로 넣음` : `v${history.versions[history.at + 1].number}과 달라진 것`}>
            {compared.details.length > 0 && (
              <div className="dd-seq-before">
                {compared.details.map((detail) => (
                  <DetailLine key={detail.field} {...detail} />
                ))}
              </div>
            )}
            {history.pending.includes(compared) && history.at === 0 && (
              <div className="dd-seq-buttons">
                <Decide change={compared} onDecide={history.onDecide} />
              </div>
            )}
          </Field>
        ))}
        {item.kind === 'call' ? (
          <CallFields {...props} call={item} />
        ) : (
          <Field label="이름">
            <Text
              key={item.label}
              label="이름"
              value={item.label}
              onSave={(value) => (item.kind !== 'comment' || oneLine(value)) && replace(withLabel(item, oneLine(value)))}
            />
          </Field>
        )}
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
          <Textarea variant="plain"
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
      {item.kind === 'call' && props.calls.get(item.id)?.file && (
        <div className="dd-seq-buttons">
          <Button size="sm" onClick={() => props.onOpenCall(item.id)}>
            <ExternalLink size={14} /> 원문으로 가기
          </Button>
          <Button size="sm" variant="outline" disabled={props.calls.get(item.id)!.isLoop} onClick={() => props.onToggleCall(item.id)}>
            {props.calls.get(item.id)!.items ? '접기' : '펼치기'}
          </Button>
        </div>
      )}
    </>
  );
}

function CallFields({ port, call, calls, callable, library }: InspectorProps & { call: Call }) {
  const info = calls.get(call.id);
  const file = info?.file ?? null;
  const trouble = library && troubleOf(info);
  const only = textOf(call.lines, 'only', '\n');
  return (
    <>
      <Field label="부르는 원문">
        <Select
          value={file?.id ?? null}
          onValueChange={(id) => {
            const next = callable.find((one) => one.id === id);
            if (next && next !== file) port.apply(pointCall(call, next));
          }}
        >
          <Select.Trigger aria-label="부르는 원문">
            <Select.Value>{file?.name ?? call.label}</Select.Value>
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.List>
                  {callable.map(({ id, name }) => (
                    <Select.Item key={id} value={id}>
                      {name}
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select>
        {trouble && (
          <p className="dd-seq-warning">
            <TriangleAlert size={12} /> {trouble}
          </p>
        )}
      </Field>
      {file && info!.drift.length > 0 && (
        <div className="dd-seq-before">
          {info!.drift.map((detail) => (
            <DetailLine key={detail.field} {...detail} />
          ))}
          <Button size="xs" variant="outline" onClick={() => port.apply(pointCall(call, file))}>
            원문에 맞추기
          </Button>
        </div>
      )}
      {USE_FIELDS.map(([field, name]) => (
        <Field key={field} label={name}>
          <p>{textOf(call.lines, field) || '없음'}</p>
        </Field>
      ))}
      <Field label="여기서만 (한 줄에 하나씩)">
        <Textarea variant="plain" key={only} aria-label="여기서만" rows={3} defaultValue={only} placeholder="원문과 다르게 하는 것만" onBlur={(event) => event.target.value !== only && port.apply(writeLines(call, 'only', event.target.value.split('\n')))} />
      </Field>
    </>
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
