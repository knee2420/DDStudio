import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { createMemoryProvider, FileSystemError, type FileSystemErrorCode } from '../../src/index';
import type { FsPageMeta } from '../page';

const ERROR_ROWS: Array<[FileSystemErrorCode, string]> = [
  ['NOT_FOUND', '존재하지 않는 파일/디렉터리 조회 시'],
  ['ALREADY_EXISTS', 'createOnly: true 또는 rename 대상이 이미 있을 때'],
  ['CONFLICT', 'expectedVersion이 디스크 최신 SHA-256 해시와 다를 때'],
  ['LOCKED', '다른 프로세스 또는 락으로 쓰기 불가할 때'],
  ['OUT_OF_WORKSPACE', '../ 탈출, 절대경로, 심볼릭 링크 루트 이탈 시'],
  ['INVALID_NAME', 'Windows 예약어(CON, NUL 등) · 금지문자 포함 시'],
  ['FILE_TOO_LARGE', 'maxTextFileSizeBytes 텍스트 읽기 상한 초과 시'],
  ['PERMISSION_DENIED', 'OS 접근 권한 거부 (EACCES / EPERM)'],
  ['IO_ERROR', '기타 입출력 실패'],
];

function ContractDemo({ log }: { log: (msg: string) => void }) {
  const [lastErr, setLastErr] = useState<string>('');
  const [mem] = useState(() => createMemoryProvider({ initialFiles: { 'a.md': 'hello' }, maxTextFileSizeBytes: 8 }));

  const trigger = async (kind: FileSystemErrorCode) => {
    try {
      if (kind === 'NOT_FOUND') await mem.readFile('missing.md');
      if (kind === 'ALREADY_EXISTS') await mem.writeFile('a.md', 'new', { createOnly: true });
      if (kind === 'CONFLICT') await mem.writeFile('a.md', 'new', { expectedVersion: 'stale-hash' });
      if (kind === 'OUT_OF_WORKSPACE') await mem.readFile('../../etc/passwd');
      if (kind === 'INVALID_NAME') await mem.writeFile('docs/CON.md', 'x');
      if (kind === 'FILE_TOO_LARGE') {
        await mem.writeFile('big.md', '1234567890');
        await mem.readFile('big.md');
      }
    } catch (err) {
      if (err instanceof FileSystemError) {
        const msg = `${err.code}: ${err.message}`;
        setLastErr(msg);
        log(msg);
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div className="fs-row">
        {(['NOT_FOUND', 'ALREADY_EXISTS', 'CONFLICT', 'OUT_OF_WORKSPACE', 'INVALID_NAME', 'FILE_TOO_LARGE'] as const).map((code) => (
          <Button key={code} size="xs" variant="outline" onClick={() => void trigger(code)}>
            {code} 유발
          </Button>
        ))}
      </div>
      {lastErr && <Badge variant="danger">{lastErr}</Badge>}
      <table className="fs-spec-table">
        <thead>
          <tr>
            <th>에러 코드</th>
            <th>발생 조건</th>
          </tr>
        </thead>
        <tbody>
          {ERROR_ROWS.map(([code, desc]) => (
            <tr key={code}>
              <td><code>{code}</code></td>
              <td>{desc}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const page: FsPageMeta = {
  group: 'core',
  order: 1,
  title: 'Contract & Errors',
  badge: 'core',
  exportPath: "import { FileSystemError, type FileSystemProvider } from 'filesystem';",
  description: '드라이버를 교체해도 유지되는 표준 CRUD/바이너리/감시/생명주기 계약과 9종의 도메인 에러 코드입니다.',
  spec: [
    { name: 'readFile / readBytes', type: '(path) => Promise<FileContent | BinaryContent>', description: '텍스트 및 바이너리 읽기 (SHA-256 version 포함)' },
    { name: 'writeFile / writeBytes', type: '(path, data, WriteFileOptions?) => Promise<FileStat>', description: 'expectedVersion · createOnly 선행 검사 후 원자적 저장' },
    { name: 'listDir / stat / exists / mkdir / rename / copy / moveToTrash', type: 'Promise<...>', description: '탐색기(Tree) · 에디터 에셋 · 리소스 관리 연산' },
    { name: 'watch / dispose', type: '(pattern, listener) / () => Promise<void>', description: 'self vs external 이벤트 구독 및 핸들 정리' },
  ],
  render: (log) => <ContractDemo log={log} />,
};

export default page;
