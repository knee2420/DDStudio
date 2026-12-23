import type { BookPage } from 'dev-book';
import { PACKAGES, USE_LABEL } from '../packageInfo';
import '../dev.css';
import { CheckTable } from './CheckTable';

/** 패키지 하나를 보여 주는 쪽. 내용은 packageInfo.ts, 시험은 packageChecks.ts에 있다 */
export function packagePage(id: string): BookPage {
  const index = PACKAGES.findIndex((p) => p.id === id);
  const info = PACKAGES[index];
  if (!info) throw new Error(`packageInfo에 없는 패키지: ${id}`);
  const rows = [
    ['하는 일', info.does],
    ['못 하는 일', info.cannot],
    ['DDStudio에서', info.role],
    ['부르는 이름', info.api === '-' ? '없음 (앱에서 쓰지 않음)' : info.api],
    ['원래 패키지 이름', info.use === 'builtin' ? `${info.name} (설치 없이 들어 있음)` : info.name],
    ['버전 · 라이선스', [info.version, info.license].filter(Boolean).join(' · ')],
  ];
  return {
    group: info.group,
    order: 10 + index,
    title: info.name,
    badge: USE_LABEL[info.use],
    exportPath: info.use === 'compare' ? '스토리북에서만 사용' : info.api === 'electronProcess' ? 'process-host/electron' : info.api === 'createProcessHost' ? 'process-host' : 'process-host/node',
    description: info.does,
    render: (log) => (
      <>
        <table className="db-spec-table ph-table">
          <tbody>
            {rows.map(([name, text]) => (
              <tr key={name}>
                <th>{name}</th>
                <td>{text}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <CheckTable log={log} packageId={id} />
      </>
    ),
  };
}
