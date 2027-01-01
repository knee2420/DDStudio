import { Answer, AskChoice } from 'contracts';
import { z } from 'zod';
import { registerAgentTool } from '../../../../../platform/agentTasks/common/agentTool';

registerAgentTool({
  id: 'agent.askUser',
  title: '사람에게 묻기',
  description: '스스로 찾아볼 수 없고, 답에 따라 결과가 크게 달라질 때만 묻는다. 여럿이면 한 번에 묻는다. 사람이 건너뛰면 스스로 정하고 무엇으로 정했는지 밝힌다',
  input: {
    asks: z
      .array(z.object({ text: z.string().min(1), why: z.string(), choices: z.array(AskChoice).max(8), allowText: z.boolean().default(true) }).refine(({ choices, allowText }) => choices.length > 0 || allowText, { error: '고를 것이나 직접 쓰기 가운데 하나는 있어야 합니다' }))
      .min(1)
      .max(5),
  },
  output: { answers: z.array(Answer) },
  access: 'read',
  say: {
    doing: '답을 기다리는 중',
    done: ({ answers }, { asks }) => {
      const picked = answers.map(({ skipped, choiceIds, text }, index) => (skipped ? '건너뜀 · 에이전트가 정함' : [...asks[index]!.choices.filter((choice) => choiceIds.includes(choice.id)).map((choice) => choice.label), ...(text ? [`"${text.slice(0, 40)}"`] : [])].join(', ')));
      return `${picked.join(' / ')}${picked.length === 1 && !answers[0]!.skipped ? '(으)로 고름' : ''}`;
    },
  },
  async run(_, { asks }, call) {
    const answers: Answer[] = [];
    for (const [index, ask] of asks.entries()) {
      if (asks.length > 1) call.report({ done: index, total: asks.length });
      answers.push(await call.ask({ ...ask, kind: 'question' }));
    }
    return { answers };
  },
});
