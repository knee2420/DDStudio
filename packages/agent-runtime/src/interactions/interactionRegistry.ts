import type { z } from 'zod';
import type { InteractionExtension } from '../contract/interaction';

/** 신규 인터랙션 확장(Mark · Evidence · Review · Ask 등)을 타입 안전하게 정의한다 */
export function defineInteraction<Kind extends string, Payload extends z.ZodType, Response extends z.ZodType>(
  extension: InteractionExtension<Kind, Payload, Response>,
): InteractionExtension<Kind, Payload, Response> {
  return extension;
}

export function createInteractionRegistry(initial: readonly InteractionExtension[] = []) {
  const extensions = new Map<string, InteractionExtension>();
  for (const ext of initial) extensions.set(ext.kind, ext);

  return {
    register<Kind extends string, Payload extends z.ZodType, Response extends z.ZodType>(
      extension: InteractionExtension<Kind, Payload, Response>,
    ): () => void {
      extensions.set(extension.kind, extension as unknown as InteractionExtension);
      return () => {
        if (extensions.get(extension.kind) === (extension as unknown as InteractionExtension)) {
          extensions.delete(extension.kind);
        }
      };
    },
    get(kind: string): InteractionExtension | undefined {
      return extensions.get(kind);
    },
    list(): InteractionExtension[] {
      return [...extensions.values()];
    },
    validatePayload(kind: string, raw: unknown): unknown {
      const ext = extensions.get(kind);
      if (!ext) throw new Error(`등록되지 않은 인터랙션 종류입니다: ${kind}`);
      const parsed = ext.payloadSchema.safeParse(raw);
      if (!parsed.success) throw new Error(`${kind} 입력 형식 오류: ${parsed.error.message}`);
      return parsed.data;
    },
    validateResponse(kind: string, raw: unknown): unknown {
      const ext = extensions.get(kind);
      if (!ext) throw new Error(`등록되지 않은 인터랙션 종류입니다: ${kind}`);
      const parsed = ext.responseSchema.safeParse(raw);
      if (!parsed.success) throw new Error(`${kind} 응답 형식 오류: ${parsed.error.message}`);
      return parsed.data;
    },
  };
}
export type InteractionRegistry = ReturnType<typeof createInteractionRegistry>;
