import { count, featurePage, message, type T } from '../features';

const add = async (t: T, times: number) => {
  for (let index = 0; index < times; index += 1) await t.click('볼트 더하기');
};

export default featurePage({
  order: 2,
  title: '볼트 수',
  does: '무료 1개, 베이직 5개, 프로 10개, 프리미엄은 제한이 없습니다. 목록에서 빼면 자리가 다시 납니다.',
  cannot: '볼트를 스스로 세지 않습니다. 지금 몇 개인지는 볼트를 맡은 쪽이 넘깁니다.',
  ours: "checkLimit('vault.count', used)",
  original: '—',
  options: { vaults: 1 },
  actions: [{ label: '볼트 셋 더하기', run: (demo) => [1, 2, 3].forEach(() => demo.addVault()) }],
  checks: [
    {
      title: '무료는 하나까지',
      steps: '볼트가 하나 있을 때 더해 본다.',
      async run(t) {
        await add(t, 1);
        await t.expect('더해지지 않는다', () => count(t), (s) => s === '볼트 1 / 1');
        await t.expect('베이직을 안내한다', () => message(t), (s) => s.includes('1개까지') && s.includes('베이직부터'));
      },
    },
    {
      title: '베이직은 다섯, 그다음은 프로',
      steps: '베이직으로 바꾸고 다섯 번 더한다.',
      async run(t) {
        await t.click('베이직');
        await add(t, 5);
        await t.expect('다섯에서 멈춘다', () => count(t), (s) => s === '볼트 5 / 5');
        await t.expect('프로를 안내한다', () => message(t), (s) => s.includes('프로부터'));
      },
    },
    {
      title: '프리미엄은 막히지 않는다',
      steps: '프리미엄으로 바꾸고 열한 번 더한다.',
      async run(t) {
        await t.click('프리미엄');
        await t.code('열한 번 더하기', () => { for (let index = 0; index < 11; index += 1) t.demo.addVault(); });
        await t.expect('열둘이 되었다', () => count(t), (s) => s === '볼트 12 / 제한 없음');
      },
    },
    {
      title: '빼면 자리가 난다',
      steps: '하나를 목록에서 빼고 다시 더한다.',
      async run(t) {
        await t.click('볼트 1 목록에서 빼기');
        await add(t, 1);
        await t.expect('새 볼트가 들어왔다', () => t.demo.vaults, (vaults) => vaults.join() === '볼트 2');
      },
    },
  ],
});
