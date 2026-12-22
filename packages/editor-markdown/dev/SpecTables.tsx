import { SLOTS, type Spec, type SpecRow } from './spec';

/** 명세를 자리마다 표 하나로 보여 준다. 빈 자리도 보여 주어 무엇이 없는지 알 수 있게 한다 */
export function SpecTables({ spec }: { spec: Spec }) {
  const filled = SLOTS.filter(({ id }) => spec.slots[id]);
  const empty = SLOTS.filter(({ id }) => !spec.slots[id]);
  return (
    <div className="spec">
      <p className="spec-files">
        {spec.files.map((file) => (
          <code key={file}>{file}</code>
        ))}
      </p>
      {filled.map(({ id, title }) => (
        <section key={id}>
          <h2>
            {title} <code>{id}</code>
          </h2>
          <SlotTable rows={spec.slots[id]!} />
        </section>
      ))}
      <section>
        <h2>쓰지 않는 자리</h2>
        <p>
          {empty.map(({ id, title }) => (
            <span key={id} className="spec-empty">
              {title} <code>{id}</code>
            </span>
          ))}
        </p>
      </section>
    </div>
  );
}

function SlotTable({ rows }: { rows: SpecRow[] }) {
  const when = rows.some((row) => row.when);
  const example = rows.some((row) => row.example);
  return (
    <table>
      <thead>
        <tr>
          <th>이름</th>
          {when && <th>언제</th>}
          <th>결과</th>
          {example && <th>누르기 전 → 누른 뒤</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index} className={row.missing ? 'missing' : undefined}>
            {/* 같은 키가 이어지면 이름은 한 번만 적는다 */}
            <td>{rows[index - 1]?.name !== row.name && <code>{row.name}</code>}</td>
            {when && <td>{row.when}</td>}
            <td>
              {row.result}
              {row.differs && <p className="spec-note">BlockNote와 다름: {row.differs}</p>}
              {row.missing && <p className="spec-note">아직 없음: {row.missing}</p>}
            </td>
            {example && (
              <td>
                {row.example && (
                  <div className="spec-example">
                    <pre>{row.example[0]}</pre>→<pre>{row.example[2]}</pre>
                  </div>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
