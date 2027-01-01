import './agentUi.css';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { useConversationState } from './context';
import { useMessages } from './messages';
import { ToolStatus } from './ToolStatus';

/** 이 대화에서 실행한 도구를 최근 것부터 보여 준다 */
export function TaskPanel() {
  const m = useMessages();
  const { tools } = useConversationState();
  return (
    <section className="agent-tasks" aria-label={m.tasks}>
      <strong>{m.tasks}</strong>
      {tools.length === 0 && <p className="agent-note">{m.tasksEmpty}</p>}
      <ul>
        {tools.toReversed().map((tool) => (
          <li key={tool.callId}>
            <Disclosure summary={<><span className="agent-tool-name">{tool.name}</span><ToolStatus status={tool.status} /></>}>
              <pre>{JSON.stringify({ input: tool.input, output: tool.output, error: tool.error }, null, 2)}</pre>
            </Disclosure>
          </li>
        ))}
      </ul>
    </section>
  );
}
