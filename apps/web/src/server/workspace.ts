import { pathFor } from "@/lib/routes";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, asc, desc, sql } from "drizzle-orm";
import type { NavGroup, NavItem } from "@/types";
import { db, type Tx, type Reader } from "./db";
import * as s from "./db/schema";
export const pages = [
  ["overview", "仪表盘", "工作空间", "dashboard"],
  ["members", "团队成员", "团队管理", "teams"],
  ["roles", "角色管理", "团队管理", "account"],
  ["settings", "团队设置", "团队管理", "settings"],
  ["menus", "菜单管理", "系统设置", "page"],
  ["logs", "操作日志", "系统设置", "clock"],
  ["profile", "个人中心", "账户", "user"],
] as const;
export const actions: Record<string, string> = {
  addMember: "添加成员",
  editMember: "编辑成员姓名",
  invite: "邀请成员",
  assign: "分配角色",
  resetPassword: "重置成员密码",
  unbindAuthenticator: "解绑 Google Authenticator",
  memberStatus: "启用或禁用成员",
  remove: "移除成员",
  role: "管理角色",
  menu: "配置菜单",
  rename: "修改团队",
};
export const required: Record<string, string> = {
  addMember: "members",
  editMember: "members",
  resetPassword: "members",
  unbindAuthenticator: "members",
  memberStatus: "members",
  invite: "members",
  remove: "members",
  assign: "members",
  role: "roles",
  menu: "menus",
  rename: "settings",
};
export const grants = new Map<string, string>([
  ...pages.filter((p) => p[0] !== "profile").map(([k, t]): [string, string] => [k, t]),
  ...Object.entries(actions),
]);

export const secret = () => randomBytes(32).toString("hex");
export const digest = (token: string) => createHash("sha256").update(token).digest("hex");

const derive = promisify(scrypt);
export async function passwordHash(password: string, salt: string) {
  return ((await derive(password, salt, 64)) as Buffer).toString("hex");
}
export async function matches(password: string, salt: string, hash: string) {
  if (password.length > 256) return false;
  const actual = await passwordHash(password, salt);
  return timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(actual, "hex"));
}
export type User = typeof s.users.$inferSelect;
export type Role = typeof s.roles.$inferSelect;
export type Menu = typeof s.menus.$inferSelect;
export type Team = { id: number; name: string };
export const dir = process.env.EMP_DATA_DIR || ".data";
export const byLogin = (login: string) => sql`lower(${s.users.login})=lower(${login})`;
export async function userByLogin(login: string, conn: Reader = db) {
  return (await conn.select().from(s.users).where(byLogin(login)).limit(1))[0] as User | undefined;
}
export async function userById(id: number, conn: Reader = db) {
  return (await conn.select().from(s.users).where(eq(s.users.id, id)).limit(1))[0] as
    | User
    | undefined;
}
export async function log(tx: Tx, team: number, actor: string, event: string, details = "") {
  await tx.insert(s.logs).values({ team, actor, event, details, at: Date.now() });
}
export async function seedMenus(tx: Tx, team: number) {
  await tx.insert(s.menus).values(
    pages.map(([key, title, section], i) => ({
      team,
      key,
      title,
      section,
      position: i + 1,
      visible: 1,
    })),
  );
}
export async function createTeam(tx: Tx, owner: number, name: string) {
  const [{ id: team }] = await tx
    .insert(s.teams)
    .values({ name, owner })
    .returning({ id: s.teams.id });
  await tx.insert(s.members).values({ team, user: owner });
  const defaults = [
    { kind: "admin", name: "管理员", permissions: Array.from(grants.keys()) },
    { kind: "member", name: "成员", permissions: ["overview"] },
    { kind: "audit", name: "审计员", permissions: ["overview", "logs"] },
  ];
  const created = await tx
    .insert(s.roles)
    .values(defaults.map(({ name, permissions }) => ({ name, permissions, team })))
    .returning();
  await tx
    .insert(s.presets)
    .values(
      created.map((r) => ({ role: r.id, kind: defaults.find((x) => x.name === r.name)!.kind })),
    );
  await seedMenus(tx, team);
  return team;
}
export async function register(tx: Tx, login: string, salt: string, hash: string) {
  const [user] = await tx.insert(s.users).values({ login, name: login, salt, hash }).returning();
  const team = await createTeam(tx, user.id, login + " 的团队");
  await log(tx, team, login, "创建账户及团队");
  return user;
}
export async function context(token: string, conn: Reader = db) {
  const { users: u, sessions: ss, teams: t, members: m, roles: r } = s;
  const [row] = await conn
    .select({
      id: u.id,
      login: u.login,
      name: u.name,
      memberName: m.displayName,
      team: t.id,
      owner: t.owner,
      teamName: t.name,
      role: m.role,
      managed: m.managed,
      roleName: r.name,
      permissions: r.permissions,
    })
    .from(ss)
    .innerJoin(u, eq(ss.user, u.id))
    .innerJoin(t, eq(ss.team, t.id))
    .innerJoin(m, and(eq(m.team, t.id), eq(m.user, u.id)))
    .leftJoin(r, and(eq(m.team, r.team), eq(m.role, r.id)))
    .where(and(eq(ss.token, token), gt(ss.expires, Date.now()), eq(m.disabled, 0)));
  return row
    ? { ...row, roleName: row.roleName || "所有者", permissions: row.permissions ?? [] }
    : null;
}
export type Context = NonNullable<Awaited<ReturnType<typeof context>>>;
export const can = (c: Context, p: string) =>
  c.id === c.owner || p === "profile" || c.permissions.includes(p);
export const sessionKey = async () => digest((await cookies()).get("emp_session")?.value || "");

const current = cache(async () => context(await sessionKey()));
export async function landingPage(token: string) {
  const c = await context(token);
  return c ? (can(c, "overview") ? "/dashboard" : "/profile") : null;
}
export async function guard(p = "profile") {
  const c = await current();
  if (!c) redirect("/");
  if (!can(c, p)) redirect("/profile?denied=1");
  return c;
}
export function availableTeams(id: number, conn: Reader) {
  const { teams: t, members: m } = s;
  return conn
    .select({ id: t.id, name: t.name })
    .from(t)
    .innerJoin(m, eq(t.id, m.team))
    .where(and(eq(m.user, id), eq(m.disabled, 0)))
    .orderBy(desc(sql`${t.owner}=${m.user}`), asc(t.id));
}
export const teams = cache(async (id: number) => await availableTeams(id, db));
export const menus = (team: number, conn: Reader = db) =>
  conn.select().from(s.menus).where(eq(s.menus.team, team)).orderBy(s.menus.position, s.menus.key);
export function teamRoles(team: number, counts = true) {
  const { roles: r, presets: p } = s;
  return db
    .select({
      id: r.id,
      name: r.name,
      permissions: r.permissions,
      kind: p.kind,
      count: counts
        ? sql<number>`(SELECT count(*)::int FROM members WHERE team=${r.team} AND role=${r.id})`
        : sql<number>`0`,
    })
    .from(r)
    .leftJoin(p, eq(p.role, r.id))
    .where(eq(r.team, team))
    .orderBy(
      sql`CASE ${p.kind} WHEN 'admin' THEN 1 WHEN 'member' THEN 2 WHEN 'audit' THEN 3 ELSE 4 END`,
      r.id,
    );
}
export async function shouldIntroduce(user: number) {
  const [row] = await db
    .select({ user: s.intros.user })
    .from(s.intros)
    .leftJoin(s.factors, eq(s.factors.user, s.intros.user))
    .where(
      and(
        eq(s.intros.user, user),
        eq(s.intros.session, await sessionKey()),
        sql`${s.factors.user} IS NULL`,
      ),
    );
  return !!row;
}
export async function navigation(c: Context) {
  const groups: NavGroup[] = [];
  for (const menu of await menus(c.team)) {
    if (!menu.visible || !can(c, menu.key)) continue;
    let group = groups.find((g) => g.label === menu.section);
    if (!group) {
      group = { label: menu.section, items: [] };
      groups.push(group);
    }
    const icon: NavItem["icon"] = pages.find(([k]) => k === menu.key)?.[3];
    group.items.push({ title: menu.title, url: pathFor(menu.key), icon });
  }
  return groups;
}
