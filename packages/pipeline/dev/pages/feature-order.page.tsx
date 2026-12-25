import { did, featurePage, order, step, type T } from '../features';

export default featurePage({
  order: 1,
  title: '이름으로 끼워 넣기',
  does: '번호가 아니라 이름으로 자리를 정합니다. 가리킨 단계의 바로 옆에 끼어듭니다.',
  cannot: '서로를 가리키는 자리는 정할 수 없습니다. 돌리기 전에 까닭을 알립니다.',
  ours: 'use({ name, before, after, run })',
  original: 'tapable의 before / stage',
  stages: () => [step('로그인'), step('등급'), step('모델 연결')],
  actions: [{ label: '돌리기', run: (demo) => void demo.run() }],
  checks: [
    {
      title: '「등급」 앞에 끼우기',
      steps: '「동의 확인」을 「등급」 앞에 끼우고 돌린다.',
      async run(t: T) {
        await t.expect('더한 순서대로 선다', () => order(t), (s) => s === '로그인 → 등급 → 모델 연결');
        await t.code("use({ name: '동의 확인', before: '등급' })", () => t.demo.insert(step('동의 확인', { before: '등급' })));
        await t.expect('「등급」 바로 앞에 선다', () => order(t), (s) => s === '로그인 → 동의 확인 → 등급 → 모델 연결');
        await t.code('run()', () => t.demo.run());
        await t.expect('보이는 순서대로 돈다', () => did(t), (s) => s === '로그인 → 동의 확인 → 등급 → 모델 연결');
      },
    },
    {
      title: '뺀 단계는 돌지 않는다',
      steps: '끼웠다가 돌려준 함수로 뺀다.',
      async run(t: T) {
        let remove = () => {};
        await t.code("use({ name: '기록', after: '로그인' })", () => (remove = t.demo.insert(step('기록', { after: '로그인' }))));
        await t.expect('「로그인」 바로 뒤에 선다', () => order(t), (s) => s === '로그인 → 기록 → 등급 → 모델 연결');
        await t.code('돌려준 함수로 빼기', () => remove());
        await t.code('run()', () => t.demo.run());
        await t.expect('처음 셋만 돈다', () => did(t), (s) => s === '로그인 → 등급 → 모델 연결');
      },
    },
    {
      title: '없는 이름을 가리키면 알린다',
      steps: '없는 단계 「결제」의 뒤에 끼운다.',
      async run(t: T) {
        let message = '';
        await t.code("use({ name: '영수증', after: '결제' })", () => {
          try {
            t.demo.insert(step('영수증', { after: '결제' }));
          } catch (error) {
            message = (error as Error).message;
          }
        });
        await t.expect('어느 단계가 무엇을 못 찾았는지 말한다', () => message, (s) => s.includes('「영수증」') && s.includes('「결제」'));
      },
    },
  ],
});
