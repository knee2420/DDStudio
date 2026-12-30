import { serveProcess } from 'process-host/worker';
import { appendFileSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

// 문서를 뜯는 일꾼 프로세스. 앱과 떨어져 있어 죽어도 앱은 멀쩡하다.
serveProcess({
  parse: async ({ path }: { path: string }) => {
    const text = readFileSync(path, 'utf8');
    await sleep(80);
    if (text.includes('깨진 파일')) {
      console.error('표를 읽다가 죽었습니다');
      process.exit(1);
    }
    return { headings: text.split('\n').filter((line) => line.startsWith('#')).map((line) => line.replace(/^#+ /, '')), text };
  },
  /** 쪽을 하나씩 읽는다. 7의 배수 쪽은 그림뿐이라 글이 없다 */
  pages: async ({ from, to, pageMs }: { from: number; to: number; pageMs: number }, { signal, progress }) => {
    const facts: string[] = [];
    const empty: number[] = [];
    for (let page = from; page <= to; page++) {
      await sleep(pageMs, undefined, { signal });
      if (page % 7 === 0) empty.push(page);
      else facts.push(`${page}쪽의 핵심`);
      progress(page - from + 1);
    }
    return { facts, empty };
  },
  /** 한 단계마다 파일에 한 글자를 적는다. 멈춘 뒤에도 글자가 느는지 밖에서 본다 */
  write: async ({ path, steps, stubborn }: { path: string; steps: number; stubborn: boolean }, { signal, progress }) => {
    for (let step = 1; step <= steps; step++) {
      await sleep(30);
      if (signal.aborted && !stubborn) throw new Error('멈추라는 말을 듣고 멈췄습니다');
      appendFileSync(path, '.');
      progress(step);
    }
    return steps;
  },
});
