import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WriteQueue } from '../src/index';
import { createLocalLightProvider } from '../src/node';

describe('폴더를 옮기는 사이에 그 안을 고치면', () => {
  it('옛 자리에 파일이 되살아나지 않는다. 늦은 저장은 거절된다', async () => {
    const rootDir = await mkdtemp(join(tmpdir(), 'ddstudio-queue-'));
    const provider = await createLocalLightProvider({ rootDir });
    try {
      for (let i = 0; i < 30; i += 1) {
        const [from, to] = [`가${i}`, `나${i}`];
        const { version } = await provider.writeFile(`${from}/a.md`, '처음');
        const moving = provider.rename(from, to);
        const results = await Promise.allSettled([provider.writeFile(`${from}/a.md`, '고침', { expectedVersion: version }), moving]);
        const isSaved = results[0].status === 'fulfilled';
        expect((await provider.readFile(`${to}/a.md`)).content).toBe(isSaved ? '고침' : '처음');
        expect(await provider.exists(from)).toBe(false);
      }
    } finally {
      await provider.dispose?.();
      await rm(rootDir, { recursive: true, force: true });
    }
  });

  it('겹치지 않는 것은 함께 하고, 겹치는 것은 온 차례대로 한다', async () => {
    const queue = new WriteQueue();
    const order: string[] = [];
    const work = (name: string, ms: number) => async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      order.push(name);
    };
    await Promise.all([queue.enqueue(['가', '나'], work('옮기기', 30)), queue.enqueue('가/a.md', work('안의 저장', 0)), queue.enqueue('가나.md', work('다른 파일', 0)), queue.enqueue('나/b.md', work('받는 폴더', 10))]);
    expect(order).toEqual(['다른 파일', '옮기기', '안의 저장', '받는 폴더']);
    // 앞의 것이 실패해도 막히지 않는다
    await expect(queue.enqueue('가', () => Promise.reject(new Error('안 됨')))).rejects.toThrow('안 됨');
    expect(await queue.enqueue('가', async () => '됨')).toBe('됨');
  });
});

it('저장하다 꺼져 남은 임시 파일은 목록에 보이지 않고, 오래되면 치운다. 이름이 비슷한 사용자 파일은 건드리지 않는다', async () => {
  const rootDir = await mkdtemp(join(tmpdir(), 'ddstudio-temp-'));
  const provider = await createLocalLightProvider({ rootDir });
  try {
    const names = ['.~a.md.tmp-0123456789ab', '.~b.md.tmp-0123456789ab', 'a.md.3158023098', '.~내 메모.tmp-초안'];
    for (const name of names) await writeFile(join(rootDir, name), '쓰다 만');
    for (const name of names.filter((one) => !one.includes('b.md'))) await utimes(join(rootDir, name), 1, 1);
    expect((await provider.listNames('', { includeHidden: true })).map(({ name }) => name).sort()).toEqual(['.~내 메모.tmp-초안', 'a.md.3158023098']);
    await expect.poll(() => readdir(rootDir)).toEqual(expect.not.arrayContaining(['.~a.md.tmp-0123456789ab']));
    expect((await readdir(rootDir)).sort()).toEqual(names.slice(1).sort());
    await provider.writeFile('새.md', '글');
    expect(await readdir(rootDir)).toHaveLength(4);
  } finally {
    await provider.dispose?.();
    await rm(rootDir, { recursive: true, force: true });
  }
});
