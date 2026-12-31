import { createDirectApiProvider } from 'agent-runtime/providers/direct-api';
import { z } from 'zod';
import { registerAgentProvider } from '../../../../../platform/agentHost/common/agentProvider';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { readJson } from '../../runtime/node/readJson';
import { createRuntimeAgentProvider } from '../../runtime/node/runtimeProvider';
import { readRateMeters } from '../common/rateMeters';

const Models = z.object({ data: z.array(z.object({ id: z.string() })) });
const OPENAI_EFFORTS = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'xhigh', label: 'XHigh' },
];

/** 키가 그대로 새지 않게, 이 컴퓨터 밖으로는 잠긴 길(https)로만 보낸다 */
function checkAddress(address: string, hasSecret: boolean): string {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (!url || !['http:', 'https:'].includes(url.protocol)) throw new AppError('invalid', '주소가 올바르지 않습니다', { hint: 'https://로 시작하는 주소를 넣어 주세요' });
  if (hasSecret && url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new AppError('invalid', '키는 https 주소로만 보냅니다', { hint: 'https://로 시작하는 주소를 넣어 주세요' });
  return address.replace(/\/+$/, '');
}

registerAgentProvider(
  createRuntimeAgentProvider({
    id: 'openaiApi',
    open: ({ launch: { fields, model, secret }, report }) =>
      createDirectApiProvider({
        baseUrl: checkAddress(fields['baseUrl']!, secret !== null),
        defaultModel: model!,
        apiKey: secret ?? undefined,
        onHeaders(headers) {
          const meters = readRateMeters(headers);
          if (meters.length > 0) report({ meters });
        },
      }),
    async inspect({ fields, secret }, signal) {
      let headers: Record<string, string> = {};
      const { data } = await readJson(`${checkAddress(fields['baseUrl']!, secret !== null)}/models`, Models, { signal, headers: secret === null ? {} : { authorization: `Bearer ${secret}` }, onHeaders: (given) => (headers = Object.fromEntries(given)) });
      const meters = readRateMeters(headers);
      return { name: `모델 ${data.length}개`, models: data.map(({ id }) => ({ id, label: id, efforts: OPENAI_EFFORTS })), meters: meters.length > 0 ? meters : null };
    },
  }),
);
