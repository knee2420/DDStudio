import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createBuilderConfig } from '../src/build/index';

const app = { appId: 'com.example.app', productName: 'App' };

it('네이티브 모듈은 asar 밖에 두고, 스스로 배포하지 않는다', () => {
  const config = createBuilderConfig({ ...app, nativeModules: ['better-sqlite3'] });
  expect(config).toMatchObject({ asar: true, asarUnpack: ['**/node_modules/better-sqlite3/**/*'], publish: null, electronFuses: { runAsNode: false } });
});

it('비어 있거나 틀린 앱 정보로는 만들지 않는다', () => {
  for (const appId of ['', 'app', 'com..app', 'com.한글']) expect(() => createBuilderConfig({ ...app, appId }), appId).toThrow(/앱 ID/);
  expect(() => createBuilderConfig({ ...app, productName: ' ' })).toThrow(/앱 이름/);
  expect(() => createBuilderConfig({ ...app, updateUrl: 'http://example.com' })).toThrow(/https/);
});

it('build와 update는 서로 모른다', async () => {
  const probe = (file: string, code: string) => probeBoundaries(join(import.meta.dirname, '..'), file, code);
  expect(await probe('src/build/probe.ts', "import '../update/core/types';")).toHaveLength(1);
  expect(await probe('src/update/core/probe.ts', "import 'electron-updater';")).toHaveLength(1);
  expect(await probe('src/update/adapter/probe.ts', "import 'electron-updater'; import '../core/types';")).toEqual([]);
});
