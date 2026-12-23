import type { Configuration } from 'electron-builder';

export interface AppIdentity {
  /** 예: com.example.app. 한 번 배포하면 바꿀 수 없다 */
  appId: string;
  productName: string;
  /** 앱 저작권 문구 */
  copyright?: string;
}

export interface BuilderOptions extends AppIdentity {
  /** electron-vite가 만든 폴더. 기본 out */
  buildDir?: string;
  outputDir?: string;
  /** asar 밖에 두어야 하는 네이티브 모듈 (예: better-sqlite3) */
  nativeModules?: readonly string[];
  /** 업데이트 파일을 둔 주소. 없으면 자동 업데이트를 넣지 않는다 */
  updateUrl?: string;
}

export class BuildConfigError extends Error {
  override readonly name = 'BuildConfigError';
}

/** electron-builder 설정을 만든다. 서명 정보는 환경 변수로 받으므로 여기에 적지 않는다. */
export function createBuilderConfig(options: BuilderOptions): Configuration {
  const { appId, productName, copyright, buildDir = 'out', outputDir = 'dist', nativeModules = [], updateUrl } = options;
  if (!/^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/i.test(appId)) throw new BuildConfigError(`앱 ID가 비었거나 모양이 맞지 않습니다: "${appId}"`);
  if (!productName.trim()) throw new BuildConfigError('앱 이름이 비었습니다');
  if (updateUrl !== undefined && !updateUrl.startsWith('https://')) throw new BuildConfigError(`업데이트 주소는 https여야 합니다: ${updateUrl}`);

  return {
    appId,
    productName,
    copyright,
    directories: { output: outputDir },
    files: [`${buildDir}/**/*`, 'package.json'],
    asar: true,
    asarUnpack: nativeModules.map((name) => `**/node_modules/${name}/**/*`),
    // 미리 만든 N-API 파일을 쓰므로 다시 빌드하지 않는다
    npmRebuild: false,
    // 배포는 사람이 승인한다. publish가 있어도 빌드가 스스로 올리지 않도록 명령은 --publish never로 부른다
    publish: updateUrl ? { provider: 'generic', url: updateUrl } : null,
    electronFuses: {
      // 설치된 앱을 일반 Node처럼 실행하거나 asar 밖의 코드로 바꿔치기하지 못하게 한다
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      onlyLoadAppFromAsar: true,
    },
    win: { target: 'nsis' },
    nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true },
    mac: { target: ['dmg', 'zip'], hardenedRuntime: true, category: 'public.app-category.productivity' },
    linux: { target: ['AppImage', 'deb'], category: 'Office' },
  };
}
