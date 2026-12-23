import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { AgentThread, AgentUiProvider, TaskPanel, type Language } from '../../src/react';
import '../dev.css';
import { createFakeConversation } from '../fakeAgent';

const PROMPTS = ['안녕', '기획서 수정해줘', '길게 써줘', '오류 내기'];

function Playground({ log }: { log: (message: string) => void }) {
  const [conversation] = useState(() => createFakeConversation());
  const [language, setLanguage] = useState<Language>('ko');
  return (
    <>
      <div className="db-row">
        {PROMPTS.map((prompt) => (
          <Button key={prompt} size="sm" onClick={() => (log(`보냄: ${prompt}`), void conversation.send(prompt))}>{prompt}</Button>
        ))}
        <Button size="sm" variant="outline" onClick={() => setLanguage(language === 'ko' ? 'en' : 'ko')}>언어: {language}</Button>
      </div>
      <div className="agent-demo">
        <AgentUiProvider conversation={conversation} language={language}>
          <AgentThread />
          <TaskPanel />
        </AgentUiProvider>
      </div>
    </>
  );
}

export default {
  group: '대화',
  order: 1,
  title: 'Chat Playground',
  badge: 'AgentThread',
  exportPath: 'agent-ui/react',
  description: '가짜 에이전트와 대화하며 스트리밍·도구·승인·멈추기·실패를 확인합니다.',
  spec: [
    { name: 'createConversation', type: '(port) => Conversation', description: '상태와 명령(send·cancel·approve·reject). 화면 없이도 쓴다' },
    { name: 'requestApproval', type: '(request) => Promise<boolean>', description: '앱이 agent-runtime의 approve에 넘긴다' },
  ],
  render: (log) => <Playground log={log} />,
} satisfies BookPage;
