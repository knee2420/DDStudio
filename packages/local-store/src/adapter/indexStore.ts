import Database from 'better-sqlite3';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import type { IndexStore } from '../core/contracts';
import { toStoreError } from './sqliteDialect';

/** 표의 모양을 바꾸면 올린다. 다르면 지우고 새로 만든다 */
const SCHEMA = 1;
const FILES = ['', '-wal', '-shm', '-journal'];

/** 닫은 뒤에 부른다. 없으면 아무 일도 없다 */
export function deleteIndexStore(path: string): void {
  for (const suffix of FILES) rmSync(path + suffix, { force: true, maxRetries: 5, retryDelay: 50 });
}

function openAt(path: string): Database.Database {
  const db = new Database(path);
  try {
    db.pragma('journal_mode = WAL');
    // 전원이 나가 마지막 것을 잃어도 다시 뽑으면 된다
    db.pragma('synchronous = NORMAL');
    const version = db.pragma('user_version', { simple: true }) as number;
    if (version !== 0 && version !== SCHEMA) throw new Error(`다른 모양의 색인입니다: ${version}`);
    if (version === 0) {
      db.transaction(() => {
        db.exec('create table files (row integer primary key autoincrement, path text not null unique, body_json text not null)');
        // 조각만 담고 본문은 담지 않는다. 자르는 일은 넣는 쪽이 하므로 여기서는 빈칸으로만 나눈다
        db.exec("create virtual table file_terms using fts5(terms, content='', contentless_delete=1, detail='none', tokenize='ascii')");
        db.pragma(`user_version = ${SCHEMA}`);
      })();
    }
    db.prepare('select count(*) from files').get();
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** 작업 폴더 하나의 색인. 깨졌거나 모양이 다르면 지우고 빈 것으로 연다 */
export function openIndexStore(path: string): IndexStore {
  let db: Database.Database;
  try {
    mkdirSync(dirname(path), { recursive: true });
    try {
      db = openAt(path);
    } catch {
      deleteIndexStore(path);
      db = openAt(path);
    }
  } catch (error) {
    throw toStoreError(error);
  }
  const load = db.prepare('select body_json from files order by path').pluck();
  const insertFile = db.prepare('insert into files(path, body_json) values (?, ?) returning row').pluck();
  const insertTerms = db.prepare('insert into file_terms(rowid, terms) values (?, ?)');
  const deleteFile = db.prepare('delete from files where path = ? returning row').pluck();
  const deleteTerms = db.prepare('delete from file_terms where rowid = ?');
  const find = db.prepare('select path from files where row in (select rowid from file_terms where file_terms match ?) order by path').pluck();
  const all = db.prepare('select path from files order by path').pluck();

  const removeOne = (file: string) => {
    const row = deleteFile.get(file);
    if (row !== undefined) deleteTerms.run(row);
  };
  const remove = db.transaction((paths: readonly string[]) => paths.forEach(removeOne));
  const put = db.transaction((entries: Parameters<IndexStore['put']>[0]) => {
    for (const { path: file, terms, body } of entries) {
      removeOne(file);
      insertTerms.run(insertFile.get(file, JSON.stringify(body)), terms.join(' '));
    }
  });
  const run = async <T>(work: () => T): Promise<T> => {
    try {
      return work();
    } catch (error) {
      throw toStoreError(error);
    }
  };
  return {
    load: () => run(() => (load.all() as string[]).map((body) => JSON.parse(body) as unknown)),
    put: (entries) => run(() => put(entries)),
    remove: (paths) => run(() => remove(paths)),
    // 조각마다 따옴표로 묶어 찾기 문법(AND, NEAR …)으로 읽히지 않게 한다
    find: (terms) => run(() => (terms.length === 0 ? all.all() : find.all(terms.map((term) => `"${term.replaceAll('"', '""')}"`).join(' AND '))) as string[]),
    close: () => void db.close(),
  };
}
