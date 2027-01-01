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
      to: { path: '^packages/', pathNot: ['^packages/$1/', '^packages/(design-kit|contracts)/'] }, // contracts는 바로 아래 규칙이 맡는다
    },
    {
      name: 'packages-know-no-app-data',
      comment: '패키지의 코어(src)는 앱의 데이터 모양(contracts)을 모른다. 타입은 스스로 정하고 앱이 맞춘다. dev와 test에서는 써도 된다.',
      severity: 'error',
      from: { path: '^packages/[^/]+/src/', pathNot: '^packages/contracts/' },
      to: { path: '^packages/contracts/' },
    },
    {
      name: 'engines-have-no-screen',
      comment: '화면이 없는 엔진 패키지는 design-kit도 쓰지 않는다.',
      severity: 'error',
      from: { path: '^packages/(agent-runtime|auth|background-tasks|citation-manager|comment|contracts|document-export|document-parsers|entitlement|filesystem|inline-completion|local-store|note-graph|orchestration|scaffold-sync|pipeline|process-host|release-kit|search-index|template-engine|web-crawler)/src/' },
      to: { path: '^packages/design-kit/' },
    },
    ...[
      // 앱의 층. 아래로만 가져온다
      ['base', []],
      ['platform', ['base']],
      ['editor', ['base', 'platform']],
      ['workbench', ['base', 'platform', 'editor']],
      ['sessions', ['base', 'platform', 'editor', 'workbench']],
    ].map(([layer, below]) => ({
      name: `app-layer-${layer}`,
      comment: '앱의 층은 base ← platform ← editor ← workbench ← sessions ← code 로만 쌓인다. 위의 것을 아래에서 가져오지 않는다.',
      severity: 'error',
      from: { path: `^apps/desktop/src/${layer}/` },
      to: { path: '^apps/desktop/src/', pathNot: `^apps/desktop/src/(${[layer, ...below].join('|')})/` },
    })),
    ...[
      // 도는 곳. common은 어디서나 돌고, 화면과 본체는 서로의 파일을 가져오지 않는다
      ['common', ['common']],
      ['browser', ['common', 'browser']],
      ['electron-browser', ['common', 'browser', 'electron-browser']],
      ['node', ['common', 'node']],
      ['electron-main', ['common', 'node', 'electron-main']],
    ].map(([place, allowed]) => ({
      name: `app-runs-in-${place}`,
      comment: '도는 곳이 다른 파일은 가져오지 않는다. 화면과 본체는 common의 contract로만 말한다.',
      severity: 'error',
      from: { path: `^apps/desktop/src/.*/${place}/` },
      to: { path: '^apps/desktop/src/.*/(common|browser|electron-browser|node|electron-main)/', pathNot: `/(${allowed.join('|')})/` },
    })),
    {
      name: 'app-common-is-pure',
      comment: 'common은 Node도 Electron도 React도 쓰지 않는다. 그래야 화면과 본체가 함께 쓴다.',
      severity: 'error',
      from: { path: '^apps/desktop/src/.*/common/' },
      to: { path: ['^node:', '^(react|react-dom|electron)$', 'node_modules/(react|react-dom|electron)/'], dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'app-requests-pass-the-pipeline',
      comment: '본체에서 로그인, 팀 규칙, 요금제를 따지는 곳은 platform/pipeline 하나다. 기능은 contract나 도구에 feature를 적거나 IRequestPipeline을 지난다.',
      severity: 'error',
      from: { path: '^apps/desktop/src/', pathNot: '^apps/desktop/src/platform/(entitlement|pipeline)/' },
      to: { path: '^apps/desktop/src/platform/entitlement/common/entitlementHost' },
    },
    {
      name: 'app-electron-stays-put',
      comment: 'Electron은 electron-main과 preload에서만 안다. 나머지는 INativeHost 같은 인터페이스로 쓴다.',
      severity: 'error',
      from: { path: '^apps/desktop/src/', pathNot: ['/electron-main/', '/sandbox/electron-browser/preload\\.ts$'] },
      to: { path: ['^electron$', 'node_modules/electron/'] },
    },
    {
      name: 'app-contrib-is-optional',
      comment: '기능(contrib)은 빼도 앱이 켜져야 한다. 모아 부르는 *.main.ts와 *.all.ts만 안다.',
      severity: 'error',
      from: { path: '^apps/desktop/src/', pathNot: ['/contrib/', '\\.(main|all)\\.ts$', '^apps/desktop/src/sessions/'] },
      to: { path: '^apps/desktop/src/(editor|workbench|sessions)/contrib/' },
    },
    {
      name: 'app-sessions-know-workbench-names',
      comment: 'sessions의 함께 쓰는 것은 아래층 기능의 common/에 있는 이름과 모양만 안다.',
      severity: 'error',
      from: { path: '^apps/desktop/src/sessions/', pathNot: ['/contrib/', '\\.(main|all)\\.ts$'] },
      to: { path: '^apps/desktop/src/(editor|workbench|sessions)/contrib/', pathNot: ['^apps/desktop/src/(editor|workbench)/contrib/[^/]+/common/'] },
    },
    {
      name: 'app-contrib-talks-through-common',
      comment: '다른 기능의 것은 그 기능의 common/에 있는 것만 쓴다.',
      severity: 'error',
      from: { path: '^apps/desktop/src/(editor|workbench|sessions)/contrib/([^/]+)/' },
      to: { path: '^apps/desktop/src/(editor|workbench|sessions)/contrib/', pathNot: ['^apps/desktop/src/$1/contrib/$2/', '^apps/desktop/src/(editor|workbench|sessions)/contrib/[^/]+/common/'] },
    },
    {
      name: 'app-editor-loads-late',
      comment: '편집기는 문서를 열 때 불러온다. 이름과 목록만 필요하면 editor-blocknote/light를, 타입만 필요하면 import type을 쓴다.',
      severity: 'error',
      from: { path: '^apps/desktop/src/', pathNot: '^apps/desktop/src/editor/browser/editors/' },
      to: { path: '^packages/editor-blocknote/src/', pathNot: '^packages/editor-blocknote/src/light\\.ts$', dynamic: false, dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'app-parsers-stay-in-host',
      comment: '문서를 뜯는 코드는 본체와 일꾼에서만 돈다. 형식의 목록만 필요하면 document-parsers/formats를 쓴다.',
      severity: 'error',
      from: { path: '^apps/desktop/src/', pathNot: '/node/' },
      to: { path: '^packages/document-parsers/src/', pathNot: '^packages/document-parsers/src/formats\\.ts$', dependencyTypesNot: ['type-only'] },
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
