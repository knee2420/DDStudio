import { BaseLlm, type BaseLlmConnection, type LlmRequest, type LlmResponse } from '@google/adk';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 정해진 대로 답하는 ADK 모델. 자료를 찾고, 고치고, 끝낸다. API 키와 네트워크가 필요 없다 */
export class ScriptedModel extends BaseLlm {
  constructor() {
    super({ model: 'scripted' });
  }
  async *generateContentAsync({ contents }: LlmRequest): AsyncGenerator<LlmResponse, void> {
    const done = contents.filter((content) => content.parts?.some((part) => part.functionResponse)).length;
    await wait(60);
    const usageMetadata = { promptTokenCount: 400 + done * 150, candidatesTokenCount: 30, totalTokenCount: 430 + done * 150 };
    const call = [{ name: 'files_find', args: { query: '매출' } }, { name: 'document_edit', args: { text: '고친 문장' } }][done];
    yield { partial: false, turnComplete: !call, usageMetadata, content: { role: 'model', parts: [call ? { functionCall: call } : { text: '고쳤습니다' }] } };
  }
  connect(): Promise<BaseLlmConnection> {
    throw new Error('실시간 연결은 쓰지 않습니다');
  }
}
