import { z } from 'zod';

export class ContractError extends Error {
  override readonly name = 'ContractError';
  constructor(
    readonly contract: string,
    readonly issues: readonly { path: string; message: string }[],
  ) {
    super(`${contract} 계약과 맞지 않습니다: ${issues.map((i) => `${i.path || '(전체)'} ${i.message}`).join(', ')}`);
  }
}

/** 프로세스 경계에서 받은 값을 확인한다. 어디가 틀렸는지 알려 주며 던진다. */
export function parseContract<S extends z.ZodType>(contract: string, schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new ContractError(
    contract,
    result.error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), message: issue.message })),
  );
}
