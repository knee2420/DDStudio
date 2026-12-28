import type { CompareItem, CompareMethod, CompareResult, Ref } from 'contracts';
import { z } from 'zod';
import type { ToolCall } from '../../../../platform/agentTasks/common/agentTool';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';

/** 견주는 방법 하나. 세는 것만 한다. 잘됐는지는 에이전트가 정한다 */
export interface CompareMethodDefinition<O extends z.ZodRawShape = z.ZodRawShape> extends CompareMethod {
  /** 쓸 수 있는 것의 종류. 빈 목록으로 불러도 되면 `optional` */
  refs: { kinds: readonly Ref['kind'][]; optional: boolean };
  /** 방법마다의 값 */
  options: O;
  run(accessor: ServicesAccessor, input: { refs: readonly Ref[]; options: z.output<z.ZodObject<O>> }, call: ToolCall): Promise<{ counts: CompareResult['counts']; items: CompareItem[] }>;
}

const methods = new Map<string, CompareMethodDefinition<any>>();
/** 방법이 늘어도 command는 늘지 않는다 */
export function registerCompareMethod<O extends z.ZodRawShape>(method: CompareMethodDefinition<O>): void {
  if (methods.has(method.id)) throw new Error(`이미 있는 방법입니다: ${method.id}`);
  methods.set(method.id, method);
}
export const getCompareMethod = (id: string): CompareMethodDefinition | undefined => methods.get(id);
export const compareMethodsFor = (refs: readonly Ref[]): CompareMethodDefinition[] => [...methods.values()].filter((method) => (refs.length === 0 ? method.refs.optional : refs.every((ref) => method.refs.kinds.includes(ref.kind))));
export const describeCompareMethod = ({ id, title, needs, counts, show, options }: CompareMethodDefinition): CompareMethod & { optionsSchema: Record<string, unknown> } => ({ id, title, needs, counts, show, optionsSchema: z.toJSONSchema(z.object(options), { io: 'input', unrepresentable: 'any' }) });
