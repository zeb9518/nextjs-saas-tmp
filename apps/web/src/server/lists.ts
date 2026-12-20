import { and, eq, lte, sql } from "drizzle-orm";
import { db } from "./db";
import { logs } from "./db/schema";
import { logCount } from "./cache";

export type SearchParams = { q?: string; page?: string; size?: string };
function pageInfo(params: SearchParams, defaultSize: number) {
  const q = String(params.q ?? "")
    .trim()
    .slice(0, 128);
  const size = [10, 20, 50].find((n) => n === Number(params.size)) ?? defaultSize;
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  return { q, size, page, pattern: "%" + q.replace(/[\\%_]/g, "\\$&") + "%" };
}
function pagination(total: number, params: ReturnType<typeof pageInfo>) {
  const { size, q } = params;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(params.page, pages);
  return { size, q, total, pages, page, offset: (page - 1) * size };
}

export async function logPage(team: number, params: SearchParams) {
  const search = pageInfo(params, 10);
  const { q, pattern } = search;
  const filter = and(
    eq(logs.team, team),
    q
      ? sql`lower(${logs.actor} || ' ' || ${logs.event} || ' ' || ${logs.details}) LIKE lower(${pattern})`
      : undefined,
  );
  const [latest] = await db
    .select({ id: logs.id, at: logs.at })
    .from(logs)
    .where(eq(logs.team, team))
    .orderBy(sql`${logs.id} DESC NULLS LAST`)
    .limit(1);
  if (!latest) return { ...pagination(0, search), entries: [] };
  // Bound both queries to the same latest ID, even if another request appends a log.
  const where = and(filter, lte(logs.id, latest.id));
  const total = await logCount(team, latest.id + "-" + latest.at, q, () => db.$count(logs, where));
  const nav = pagination(total, search);
  // Traverse the index from the nearer end, including for a partial last page.
  const take = Math.min(nav.size, total - nav.offset);
  const fromEnd = total - nav.offset - take;
  const reverse = fromEnd < nav.offset;
  const entries = total
    ? await db
        .select()
        .from(logs)
        .where(where)
        .orderBy(reverse ? sql`${logs.id} ASC NULLS FIRST` : sql`${logs.id} DESC NULLS LAST`)
        .limit(take)
        .offset(reverse ? fromEnd : nav.offset)
    : [];
  return { ...nav, entries: reverse ? entries.reverse() : entries };
}

type Person = {
  id: number;
  login: string;
  name: string;
  role: number | null;
  roleName: string | null;
  pending: boolean;
  managed: number;
  disabled: number;
  bound: boolean;
};
export async function memberPage(team: number, params: SearchParams) {
  const search = pageInfo(params, 20);
  const roster = sql`(SELECT user_id,role,managed,disabled,display_name,false pending FROM members WHERE team=${team}
   UNION ALL SELECT user_id,role,0,0,NULL,true FROM invites WHERE team=${team}) m`;
  const filter = search.q
    ? sql`WHERE u.login ILIKE ${search.pattern} OR COALESCE(m.display_name,u.name) ILIKE ${search.pattern}`
    : sql.empty();
  const {
    rows: [{ total }],
  } = await db.execute<{ total: number }>(sql`SELECT count(*)::int total FROM ${roster}
    ${search.q ? sql`JOIN users u ON u.id=m.user_id` : sql.empty()} ${filter}`);
  const nav = pagination(total, search);
  const { rows } = await db.execute<Person>(sql`
    SELECT u.id,u.login,COALESCE(m.display_name,u.name) name,m.role,m.managed,m.disabled,m.pending,r.name "roleName",
      CASE WHEN m.pending THEN false ELSE EXISTS (SELECT 1 FROM totp_factors f WHERE f.user_id=u.id) END bound
    FROM ${roster} JOIN users u ON u.id=m.user_id LEFT JOIN roles r ON r.team=${team} AND r.id=m.role
    ${filter} ORDER BY m.pending,m.role IS NOT NULL,m.user_id LIMIT ${nav.size} OFFSET ${nav.offset}`);
  return {
    ...nav,
    members: rows.filter((m) => !m.pending),
    pending: rows.filter((m) => m.pending),
  };
}
