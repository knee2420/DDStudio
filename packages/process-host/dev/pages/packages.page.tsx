import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Fragment } from 'react';
import { PACKAGES, USE_LABEL } from '../packageInfo';
import '../dev.css';

const VARIANT = { core: 'success', builtin: 'accent', compare: 'neutral' } as const;
const groups = [...new Set(PACKAGES.map((p) => p.group))];

const Packages = () => (
  <table className="db-spec-table ph-table">
    <thead>
      <tr><th>패키지</th><th>쓰임</th><th>하는 일</th><th>DDStudio에서</th><th>부르는 이름</th></tr>
    </thead>
    <tbody>
      {groups.map((group) => (
        <Fragment key={group}>
          <tr data-head><td colSpan={5}>{group}</td></tr>
          {PACKAGES.filter((p) => p.group === group).map((p) => (
            <tr key={p.id}>
              <td><a href={`#/pkg-${p.id}`}>{p.name}</a></td>
              <td><Badge variant={VARIANT[p.use]}>{USE_LABEL[p.use]}</Badge></td>
              <td>{p.does}</td>
              <td>{p.role}</td>
              <td><code>{p.api}</code></td>
            </tr>
          ))}
        </Fragment>
      ))}
      <tr data-head><td colSpan={5}>설치하지 않음</td></tr>
      <tr>
        <td>pm2</td>
        <td><Badge variant="danger">제외</Badge></td>
        <td>서버 프로그램을 항상 켜 둔다</td>
        <td>서버용이고, 라이선스(AGPL-3.0)가 앱에 넣기에 부담스럽다</td>
        <td><code>-</code></td>
      </tr>
    </tbody>
  </table>
);

export default {
  group: '소개',
  order: 2,
  title: '패키지 목록',
  badge: '15개',
  exportPath: 'process-host',
  description: 'process-host를 이루는 패키지와 맡은 기능입니다. 이름을 누르면 그 기능을 직접 돌려 볼 수 있습니다.',
  render: () => <Packages />,
} satisfies BookPage;
