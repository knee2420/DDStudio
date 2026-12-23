import { ESLint } from 'eslint';
import { join } from 'node:path';

/** 있지도 않은 파일에 코드를 넣어 보고 층 규칙 오류 문구를 돌려준다. 규칙이 실제로 막는지 시험할 때 쓴다. */
export async function probeBoundaries(root, file, code) {
  const eslint = new ESLint({ cwd: root });
  const [result] = await eslint.lintText(code, { filePath: join(root, file) });
  return result.messages.filter((m) => m.ruleId === 'boundaries/dependencies').map((m) => m.message);
}
