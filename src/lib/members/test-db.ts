// For tests: an in-memory SQLite database that behaves like D1.
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Db, DbStatement } from "./people.ts";

const migrations = new URL("../../../migrations/", import.meta.url);

export function createTestDb(): Db {
  const sqlite = new DatabaseSync(":memory:", {
    enableForeignKeyConstraints: true,
  });
  for (const file of readdirSync(migrations).sort()) {
    sqlite.exec(readFileSync(new URL(file, migrations), "utf8"));
  }

  function statement(sql: string, values: SQLInputValue[]): DbStatement {
    return {
      bind: (...bound) => statement(sql, bound as SQLInputValue[]),
      async first<T>() {
        const row = sqlite.prepare(sql).get(...values);
        return row ? ({ ...row } as T) : null;
      },
      async all<T>() {
        const rows = sqlite.prepare(sql).all(...values);
        return { results: rows.map((row) => ({ ...row }) as T) };
      },
      async run() {
        const { changes } = sqlite.prepare(sql).run(...values);
        return { meta: { changes: Number(changes) } };
      },
    };
  }

  return { prepare: (sql) => statement(sql, []) };
}
