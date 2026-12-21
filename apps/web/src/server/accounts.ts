import { cookies } from "next/headers";
import { and, eq, gt, inArray } from "drizzle-orm";
import { db, type Reader } from "./db";
import { sessions, users, members } from "./db/schema";
import { digest } from "./workspace";

export const accountLimit = 10;
const savedCookie = "emp_accounts";
export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
} as const;
export async function browserTokens() {
  const jar = await cookies();
  return [
    ...new Set(
      [
        jar.get("emp_session")?.value ?? "",
        ...(jar.get(savedCookie)?.value ?? "").split("."),
      ].filter((t) => /^[a-f0-9]{64}$/.test(t)),
    ),
  ].slice(0, accountLimit);
}

// Only the public projection below may cross the server/client boundary.
export async function browserSessions(tokens: string[], conn: Reader = db) {
  if (!tokens.length) return [];
  const keys = tokens.map(digest);
  const rows = await conn
    .select({
      key: sessions.token,
      id: users.id,
      login: users.login,
      name: users.name,
      expires: sessions.expires,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.user))
    .innerJoin(members, and(eq(members.user, sessions.user), eq(members.team, sessions.team)))
    .where(
      and(inArray(sessions.token, keys), gt(sessions.expires, Date.now()), eq(members.disabled, 0)),
    );
  return rows.map((row) => ({ ...row, token: tokens[keys.indexOf(row.key)] }));
}
export async function otherAccounts(current?: number) {
  const tokens = await browserTokens();
  if (current && tokens.length === 1) return [];
  return (await browserSessions(tokens))
    .filter((a) => a.id !== current)
    .map(({ id, name, login }) => ({ id, name, login }));
}
export async function setAccounts(
  active: { token: string; expires: number },
  others: { token: string; expires: number }[],
) {
  const jar = await cookies();
  jar.set("emp_session", active.token, { ...cookieOptions, expires: new Date(active.expires) });
  if (!others.length) jar.delete(savedCookie);
  else
    jar.set(savedCookie, others.map((a) => a.token).join("."), {
      ...cookieOptions,
      expires: new Date(Math.max(...others.map((a) => a.expires))),
    });
}
