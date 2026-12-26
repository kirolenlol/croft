import type { DatabaseSync } from "node:sqlite";

/**
 * SQLite from Node itself. A separate native library would be blocked on some
 * new Windows PCs (Smart App Control) or fail without the Visual C++ runtime.
 */
export function openDatabase(path: string): DatabaseSync {
  // Node 22 and 24 announce that this module is experimental. Hide only that notice.
  const warn = process.emitWarning;
  process.emitWarning = () => {};
  try {
    const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
    const db = new DatabaseSync(path);
    db.exec("PRAGMA busy_timeout=5000");
    return db;
  } finally {
    process.emitWarning = warn;
  }
}
/** Everything a town's database may contain. */
export const schema = `
 CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY AUTOINCREMENT,event TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS embeddings(eventId INTEGER PRIMARY KEY, weights TEXT NOT NULL);
 CREATE TRIGGER IF NOT EXISTS no_update BEFORE UPDATE ON journal BEGIN SELECT RAISE(ABORT,'immutable'); END;
 CREATE TRIGGER IF NOT EXISTS no_delete BEFORE DELETE ON journal BEGIN SELECT RAISE(ABORT,'immutable'); END;`;
export function schemaVersion(db: DatabaseSync) {
  return Number(db.prepare("PRAGMA user_version").get()?.user_version);
}
/** Runs every statement or none of them. */
export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    if (db.isTransaction !== false) db.exec("ROLLBACK");
    throw e;
  }
}
