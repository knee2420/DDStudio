import { expect, it, vi } from 'vitest';
import { createBackgroundTasks, type RunContext, type TaskKind } from '../src';

const gate = () => {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, opened };
};
async function start(run: (name: string, context: RunContext) => Promise<void>) {
  const tasks = createBackgroundTasks({ resources: { model: 1 } });
  const kind: TaskKind<string, string> = { name: 'work', label: '일', parse: String, split: (name) => [{ key: name, input: name }], uses: ['model'], afterRestart: 'mark', run: async (name, context) => (await run(name, context), { summary: name }) };
  tasks.register(kind);
  await tasks.open();
  const statusOf = (id: string) => tasks.get(id)!.items[0]!.status;
  return { tasks, statusOf, running: () => tasks.seats()[0]!.running, submit: (name: string) => tasks.submit({ kind: 'work', input: name, owner: name }) };
}

it('바깥의 일을 기다리는 동안 자리를 내놓고, 돌아올 때 다시 줄을 선다', async () => {
  const [outside, second] = [gate(), gate()];
  const { tasks, statusOf, submit } = await start((name, { rest }) => (name === 'a' ? rest(() => outside.opened, '바깥을 기다림') : second.opened));
  const a = await submit('a');
  const b = await submit('b');
  await vi.waitFor(() => expect([statusOf(a.id), statusOf(b.id)]).toEqual(['paused', 'running']));
  expect(tasks.get(a.id)!.items[0]!.doing).toBe('바깥을 기다림');
  outside.open();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(tasks.get(a.id)!.finishedAt).toBeNull();
  second.open();
  expect((await tasks.wait(a.id)).status).toBe('done');
});

it('묻는 것과 기다리는 것이 겹치면, 답한 뒤에는 아직 기다리는 모습으로 돌아간다', async () => {
  const outside = gate();
  const { tasks, statusOf, submit, running } = await start(async (_, { rest, ask }) => void (await Promise.all([rest(() => outside.opened), ask('이렇게 할까요?')])));
  const { id, items: [item] } = await submit('a');
  await vi.waitFor(() => expect(statusOf(id)).toBe('asking'));
  tasks.answer(item!.id, true);
  await vi.waitFor(() => expect(statusOf(id)).toBe('paused'));
  expect(tasks.get(id)!.items[0]!.question).toBeNull();
  expect(running()).toBe(0);
  outside.open();
  expect((await tasks.wait(id)).status).toBe('done');
});

it('다시 앉기를 기다리는 사이에 또 쉬어도 자리를 두 번 잡지 않는다', async () => {
  const [first, second, blocker] = [gate(), gate(), gate()];
  const { tasks, submit, statusOf, running } = await start(async (name, { rest }) => {
    if (name !== 'a') return blocker.opened;
    const one = rest(() => first.opened);
    await first.opened;
    await new Promise((resolve) => setTimeout(resolve, 5));
    await Promise.all([one, rest(() => second.opened)]);
  });
  const a = await submit('a');
  const b = await submit('b');
  await vi.waitFor(() => expect(statusOf(b.id)).toBe('running'));
  first.open();
  await new Promise((resolve) => setTimeout(resolve, 20));
  second.open();
  blocker.open();
  await Promise.all([tasks.wait(a.id), tasks.wait(b.id)]);
  expect(running()).toBe(0);
  expect((await tasks.wait((await submit('c')).id)).status).toBe('done');
});

it('맡길 때 준 값을 다시 읽는다', async () => {
  const { tasks, submit } = await start(async () => undefined);
  const { items: [item] } = await submit('a');
  expect(tasks.input(item!.id)).toBe('a');
  expect(tasks.input('없는/0')).toBeUndefined();
});
