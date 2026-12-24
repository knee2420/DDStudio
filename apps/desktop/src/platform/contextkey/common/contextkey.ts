import { Emitter, type Event } from '../../../base/common/event';
import { registerSingleton } from '../../instantiation/common/extensions';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

export type ContextValue = string | number | boolean | null;

/** 「쓸 수 있는 때」에 쓰는 이름 하나. 처음 값도 함께 정한다 */
export class ContextKey<T extends ContextValue> {
  constructor(
    readonly name: string,
    readonly initial: T,
  ) {
    initials.set(name, initial);
  }
}
const initials = new Map<string, ContextValue>();

type Test = (get: (name: string) => ContextValue) => boolean;
const parsed = new Map<string, Test>();

/** `문서가열림 && !일하는중 || 종류 == 'md'`. 묶음 괄호는 쓰지 않는다 */
function parse(expression: string): Test {
  let test = parsed.get(expression);
  if (!test) {
    const terms = expression.split('||').map((group) => group.split('&&').map(parseTerm));
    test = (get) => terms.some((group) => group.every((term) => term(get)));
    parsed.set(expression, test);
  }
  return test;
}
function parseTerm(raw: string): Test {
  const compare = /^\s*([\w.]+)\s*(==|!=)\s*'?([^']*?)'?\s*$/.exec(raw);
  if (compare) {
    const [, name, operator, value] = compare;
    return (get) => (String(get(name!)) === value) === (operator === '==');
  }
  const flag = /^\s*(!?)\s*([\w.]+)\s*$/.exec(raw);
  if (!flag) throw new Error(`쓸 수 있는 때를 읽지 못했습니다: ${raw}`);
  const [, not, name] = flag;
  return (get) => Boolean(get(name!)) !== (not === '!');
}

export const IContextKeyService = createServiceIdentifier<IContextKeyService>('contextKeyService');
export interface IContextKeyService {
  readonly onDidChange: Event<void>;
  get<T extends ContextValue>(key: ContextKey<T>): T;
  set<T extends ContextValue>(key: ContextKey<T>, value: T): void;
  /** 비어 있으면 언제나 됨 */
  matches(when: string | undefined): boolean;
}

export class ContextKeyService implements IContextKeyService {
  private readonly values = new Map<string, ContextValue>();
  private readonly changed = new Emitter<void>();
  readonly onDidChange = this.changed.event;

  get<T extends ContextValue>(key: ContextKey<T>): T {
    return this.read(key.name) as T;
  }
  set<T extends ContextValue>(key: ContextKey<T>, value: T): void {
    if (Object.is(this.read(key.name), value)) return;
    this.values.set(key.name, value);
    this.changed.fire();
  }
  matches(when: string | undefined): boolean {
    return !when || parse(when)((name) => this.read(name));
  }
  private read(name: string): ContextValue {
    return this.values.get(name) ?? initials.get(name) ?? null;
  }
}
registerSingleton(IContextKeyService, ContextKeyService, []);
