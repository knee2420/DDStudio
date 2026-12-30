import { createGoogleAdkProvider } from 'agent-runtime/providers/google-adk';
import { z } from 'zod';
import { registerAgentProvider } from '../../../../../platform/agentHost/common/agentProvider';
import { product } from '../../../../../platform/product/common/product';
import { readJson } from '../../runtime/node/readJson';
import { createRuntimeAgentProvider } from '../../runtime/node/runtimeProvider';

const Models = z.object({ models: z.array(z.object({ name: z.string(), displayName: z.string().optional(), supportedGenerationMethods: z.array(z.string()).default([]) })).default([]) });
/** 추론을 부탁할 수 있는 것. 그렇지 않은 모델에 부탁하면 실패한다 */
const canThink = (model: string) => /^gemini-(?!1|2\.0)/.test(model);

registerAgentProvider(
  createRuntimeAgentProvider({
    id: 'googleAdk',
    open: ({ launch: { model, secret } }) => createGoogleAdkProvider({ model: model!, apiKey: secret!, emitThoughts: canThink(model!), appName: product.applicationName }),
    async inspect({ secret }, signal) {
      const server = process.env['GOOGLE_GEMINI_BASE_URL'] ?? 'https://generativelanguage.googleapis.com';
      const { models } = await readJson(`${server.replace(/\/$/, '')}/v1beta/models?pageSize=1000`, Models, { signal, headers: { 'x-goog-api-key': secret! } });
      const usable = models.filter((model) => model.supportedGenerationMethods.includes('generateContent')).map(({ name, displayName }) => ({ id: name.replace(/^models\//, ''), label: displayName ?? name }));
      return { name: `Google Gemini · 모델 ${usable.length}개`, models: usable, meters: null };
    },
  }),
);
