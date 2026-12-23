import type { BookPage } from 'dev-book';
import { Input } from 'design-kit/core/inputs/input';
import { useState } from 'react';
import { createBuilderConfig } from '../../src/build/index';

function ConfigPreview() {
  const [appId, setAppId] = useState('com.example.ddstudio');
  const [updateUrl, setUpdateUrl] = useState('https://download.example.com');
  let result: string;
  let failed = false;
  try {
    result = JSON.stringify(createBuilderConfig({ appId, productName: 'DDStudio', nativeModules: ['better-sqlite3'], updateUrl: updateUrl || undefined }), null, 2);
  } catch (error) {
    failed = true;
    result = (error as Error).message;
  }
  return (
    <>
      <label>앱 ID <Input value={appId} onValueChange={setAppId} aria-label="앱 ID" /></label>
      <label>업데이트 주소 <Input value={updateUrl} onValueChange={setUpdateUrl} aria-label="업데이트 주소" /></label>
      <pre className="db-pre db-pre-tall" data-testid="config" role={failed ? 'alert' : undefined}>{result}</pre>
    </>
  );
}

export default {
  group: '빌드',
  order: 2,
  title: 'Builder Config',
  badge: 'build',
  exportPath: 'release-kit/build',
  description: '앱 정보를 바꾸면 electron-builder에 넘길 설정이 어떻게 되는지 봅니다. 예시 값이며 실제 앱 ID가 아닙니다.',
  render: () => <ConfigPreview />,
} satisfies BookPage;
