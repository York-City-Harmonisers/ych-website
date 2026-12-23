// For tests: an in-memory SQLite database that behaves like D1.
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Db, DbStatement } from "./people.ts";

const migrations = new URL("../../../migrations/", import.meta.url);

export function createTestDb(): Db {
  const sqlite = new DatabaseSync(":memory:", {
    enableForeignKeyConstraints: true,
  });
  const files = readdirSync(migrations).filter((file) => file.endsWith(".sql"));
  for (const file of files.sort()) {
    sqlite.exec(readFileSync(new URL(file, migrations), "utf8"));
  }

  function statement(sql: string, values: SQLInputValue[]): DbStatement {
    // D1 rejects a wrong number of values, where node:sqlite would use NULL.
    // This counts every "?", so don't put one in a string or a comment.
    function prepared() {
      if (values.length !== sql.split("?").length - 1) {
        throw new Error("Wrong number of parameter bindings for SQL query.");
      }
      return sqlite.prepare(sql);
    }

    return {
      bind: (...bound) => statement(sql, bound as SQLInputValue[]),
      async first<T>() {
        const row = prepared().get(...values);
        return row ? ({ ...row } as T) : null;
      },
      async all<T>() {
        const rows = prepared().all(...values);
        return { results: rows.map((row) => ({ ...row }) as T) };
      },
      async run() {
        const { changes } = prepared().run(...values);
        return { meta: { changes: Number(changes) } };
      },
    };
  }

  return { prepare: (sql) => statement(sql, []) };
}
