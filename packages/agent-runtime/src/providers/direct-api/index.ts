import type { AgentProvider } from '../../contract/types';

export interface DirectApiProviderOptions {
  id?: string;
  baseUrl: string;
  defaultModel: string;
  apiKey?: string;
  resolveApiKey?: () => Promise<string | undefined> | string | undefined;
  /** 테스트·프록시 주입용 fetch */
  fetchImpl?: typeof fetch;
  onHeaders?: (headers: Record<string, string>) => void;
}

/**
 * BYOK (본인 무료/유료 API · 로컬 Ollama/vLLM · OpenAI-compatible 게이트웨이)용 Direct API Provider.
 */
export function createDirectApiProvider(options: DirectApiProviderOptions): AgentProvider {
  const fetcher = options.fetchImpl ?? globalThis.fetch;

  return {
    id: options.id ?? 'direct-api',
    async *run({ prompt, model, instruction, signal }) {
      const apiKey = options.resolveApiKey ? await options.resolveApiKey() : options.apiKey;
      const endpoint = `${options.baseUrl.replace(/\/$/, '')}/chat/completions`;
      const messages = [
        ...(instruction ? [{ role: 'system', content: instruction }] : []),
        { role: 'user', content: prompt },
      ];

      const response = await fetcher(endpoint, {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: model ?? options.defaultModel,
          messages,
          stream: false,
        }),
      });

      const headerRecord: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headerRecord[key] = value;
      });
      options.onHeaders?.(headerRecord);

      if (response.status === 401 || response.status === 403) {
        const err = new Error(`인증 실패 (${response.status}): API 키를 확인해 주세요`) as Error & { code: string };
        err.code = 'auth_failed';
        throw err;
      }
      if (response.status === 429) {
        const err = new Error(`요청 한도 초과 (429): 잠시 후 다시 시도하거나 폴백 모델로 전환하세요`) as Error & { code: string };
        err.code = 'rate_limited';
        throw err;
      }
      if (!response.ok) {
        throw new Error(`Direct API 오류 (${response.status}): ${await response.text().catch(() => response.statusText)}`);
      }

      const data = (await response.json()) as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const content = data.choices?.[0]?.message?.content ?? '';
      if (content) yield { type: 'text', delta: content };
      if (data.usage) {
        yield {
          type: 'usage',
          model: model ?? options.defaultModel,
          usage: {
            input: data.usage.prompt_tokens ?? 0,
            output: data.usage.completion_tokens ?? 0,
          },
        };
      }
    },
  };
}
