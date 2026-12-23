import { Badge } from 'design-kit/core/display/badge';
import { Input } from 'design-kit/core/inputs/input';
import { useState } from 'react';
import { matchGlob, normalizeWorkspacePath } from '../../src/index';
import type { FsPageMeta } from '../page';

function PathGlobDemo() {
  const [rawPath, setRawPath] = useState('docs\\..\\specs\\layout.md');
  const [globPattern, setGlobPattern] = useState('**/*.md');

  let normalized = '';
  let error = '';
  let matched = false;
  try {
    normalized = normalizeWorkspacePath(rawPath);
    matched = matchGlob(globPattern, normalized);
  } catch (err) {
    error = (err as Error).message;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '520px' }}>
      <label>
        <div style={{ fontSize: 'var(--dd-ui-size-xs)', color: 'var(--dd-muted)', marginBottom: '4px' }}>입력 경로 (예: ../secret, docs/CON.md, docs\\spec.md)</div>
        <Input size="sm" value={rawPath} onValueChange={setRawPath} />
      </label>
      <label>
        <div style={{ fontSize: 'var(--dd-ui-size-xs)', color: 'var(--dd-muted)', marginBottom: '4px' }}>Glob 패턴</div>
        <Input size="sm" value={globPattern} onValueChange={setGlobPattern} />
      </label>
      {error ? (
        <Badge variant="danger">차단됨: {error}</Badge>
      ) : (
        <div className="fs-row">
          <Badge variant="success">정규화: {normalized}</Badge>
          <Badge variant={matched ? 'accent' : 'outline'}>Glob 매칭: {matched ? '일치' : '불일치'}</Badge>
        </div>
      )}
    </div>
  );
}

const page: FsPageMeta = {
  group: 'core',
  order: 3,
  title: 'PathGuard & Glob 테스터',
  badge: 'core',
  exportPath: "import { normalizeWorkspacePath, matchGlob } from 'filesystem';",
  description: '워크스페이스 루트 탈출(../), Windows 예약어(CON/NUL), 금지문자 차단 및 POSIX 상대 경로 정규화를 검증합니다.',
  render: () => <PathGlobDemo />,
};

export default page;
