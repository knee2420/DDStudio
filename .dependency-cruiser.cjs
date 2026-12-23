// 저장소 전체의 가져오기 규칙 (패키지 사이). 패키지 안의 층 규칙은 각 패키지의 eslint.config.js에 있다.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      comment: '서로 물고 도는 가져오기를 만들지 않는다.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'packages-not-to-apps',
      comment: '패키지는 앱을 모른다. 앱이 패키지를 가져다 쓴다.',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'no-relative-across-packages',
      comment: '다른 패키지·앱의 파일을 상대 경로로 가져오지 않는다. package.json에 적고 패키지 이름(출구)으로 가져온다.',
      severity: 'error',
      from: { path: '^(apps|packages)/([^/]+)/' },
      to: { path: '^(apps|packages)/', pathNot: '^$1/$2/', dependencyTypes: ['local'] },
    },
    {
      name: 'product-code-stands-alone',
      comment: '패키지의 제품 코드(src)는 서로를 모른다. 함께 쓰는 것은 design-kit뿐이고, 이어 붙이는 일은 앱이 한다. dev와 test는 자유롭다.',
      severity: 'error',
      from: { path: '^packages/([^/]+)/src/', pathNot: '^packages/dev-book/' },
      to: { path: '^packages/', pathNot: ['^packages/$1/', '^packages/design-kit/'] },
    },
    {
      name: 'engines-have-no-screen',
      comment: '화면이 없는 엔진 패키지는 design-kit도 쓰지 않는다.',
      severity: 'error',
      from: { path: '^packages/(agent-runtime|contracts|filesystem|local-store|process-host|release-kit)/src/' },
      to: { path: '^packages/design-kit/' },
    },
    {
      name: 'not-to-unresolvable',
      comment: '찾을 수 없는 대상을 가져오지 않는다. 패키지의 출구(exports)에 없는 깊은 경로도 여기서 걸린다.',
      severity: 'error',
      from: {},
      // vite가 처리하는 원본 가져오기(?raw)와 타입 이름(vite/client)은 제외
      to: { couldNotResolve: true, pathNot: ['\\?raw$', '^vite/client$'] },
    },
    {
      name: 'no-non-package-json',
      comment: 'package.json에 적지 않은 패키지를 가져오지 않는다.',
      severity: 'error',
      from: {},
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(node_modules|out|dist|\\.vitest|\\.turbo)/' },
    tsPreCompilationDeps: true,
    combinedDependencies: false,
    enhancedResolveOptions: {
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'],
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types'],
    },
  },
};
