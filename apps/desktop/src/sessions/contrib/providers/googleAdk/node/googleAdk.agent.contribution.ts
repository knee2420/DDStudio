import { createGoogleAdkProvider } from 'agent-runtime/providers/google-adk';
import { z } from 'zod';
import { registerAgentProvider } from '../../../../../platform/agentHost/common/agentProvider';
import { product } from '../../../../../platform/product/common/product';
import { readJson } from '../../runtime/node/readJson';
import { createRuntimeAgentProvider } from '../../runtime/node/runtimeProvider';
import { canThink, GOOGLE_THINKING_EFFORTS } from '../common/efforts';

const Models = z.object({ models: z.array(z.object({ name: z.string(), displayName: z.string().optional(), supportedGenerationMethods: z.array(z.string()).default([]) })).default([]) });

registerAgentProvider(
  createRuntimeAgentProvider({
    id: 'googleAdk',
    open: ({ launch: { model, secret } }) => createGoogleAdkProvider({ model: model!, apiKey: secret!, emitThoughts: canThink(model!), appName: product.applicationName }),
    async inspect({ secret }, signal) {
      const server = process.env['GOOGLE_GEMINI_BASE_URL'] ?? 'https://generativelanguage.googleapis.com';
      const { models } = await readJson(`${server.replace(/\/$/, '')}/v1beta/models?pageSize=1000`, Models, { signal, headers: { 'x-goog-api-key': secret! } });
      const usable = models.filter((model) => model.supportedGenerationMethods.includes('generateContent')).map(({ name, displayName }) => {
        const id = name.replace(/^models\//, '');
        return { id, label: displayName ?? name, ...(canThink(id) && { efforts: [...GOOGLE_THINKING_EFFORTS] }) };
      });
      return { name: `Google Gemini · 모델 ${usable.length}개`, models: usable, meters: null };
    },
  }),
);
