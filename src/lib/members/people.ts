// The list of who may get into the members' area.
import { normaliseEmail, type Member } from "./identity.ts";

/** The part of Cloudflare's D1 that is used here, so tests can stand in for it. */
export interface Db {
  prepare(sql: string): DbStatement;
  /** Runs them in order. If one fails, none of them happen. */
  batch<T>(statements: DbStatement[]): Promise<{ results: T[] }[]>;
}

export interface DbStatement {
  bind(...values: unknown[]): DbStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}

interface MemberRow {
  email: string;
  name: string;
  is_admin: number;
}

const selectMembers = "SELECT email, name, is_admin FROM members";

// Part of the same statement as the change, so two changes made at once
// cannot both get past it.
const notTheLastAdmin =
  "(is_admin = 0 OR (SELECT count(*) FROM members WHERE is_admin = 1) > 1)";

function toMember(row: MemberRow): Member {
  return { email: row.email, name: row.name, isAdmin: row.is_admin === 1 };
}

export async function findMember(
  db: Db,
  email: string,
): Promise<Member | null> {
  const row = await db
    .prepare(`${selectMembers} WHERE email = ?`)
    .bind(normaliseEmail(email))
    .first<MemberRow>();
  return row ? toMember(row) : null;
}

export async function listMembers(db: Db): Promise<Member[]> {
  const { results } = await db
    .prepare(`${selectMembers} ORDER BY name COLLATE NOCASE, email`)
    .all<MemberRow>();
  return results.map(toMember);
}

export async function addMember(
  db: Db,
  person: { email: string; name: string },
): Promise<"added" | "exists" | "invalid"> {
  const email = normaliseEmail(person.email);
  const name = person.name.trim();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) || !name)
    return "invalid";
  const { meta } = await db
    .prepare(
      "INSERT INTO members (email, name) VALUES (?, ?) ON CONFLICT (email) DO NOTHING",
    )
    .bind(email, name)
    .run();
  return meta.changes ? "added" : "exists";
}

export async function removeMember(
  db: Db,
  email: string,
): Promise<"done" | "last-admin" | "not-found"> {
  const { meta } = await db
    .prepare(`DELETE FROM members WHERE email = ? AND ${notTheLastAdmin}`)
    .bind(normaliseEmail(email))
    .run();
  return meta.changes ? "done" : whyUnchanged(db, email);
}

export async function setAdmin(
  db: Db,
  email: string,
  isAdmin: boolean,
): Promise<"done" | "last-admin" | "not-found"> {
  const sql = isAdmin
    ? "UPDATE members SET is_admin = 1 WHERE email = ?"
    : `UPDATE members SET is_admin = 0 WHERE email = ? AND ${notTheLastAdmin}`;
  const { meta } = await db.prepare(sql).bind(normaliseEmail(email)).run();
  return meta.changes ? "done" : whyUnchanged(db, email);
}

/** Only for the message: the change has already been refused. */
async function whyUnchanged(
  db: Db,
  email: string,
): Promise<"last-admin" | "not-found"> {
  return (await findMember(db, email)) ? "last-admin" : "not-found";
}
