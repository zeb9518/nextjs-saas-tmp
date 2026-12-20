import { pathFor } from "@/lib/routes";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { randomBytes, createHash, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NavGroup, NavItem } from "@/types";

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
export const passwordHash = (password: string, salt: string) =>
  scryptSync(password, salt, 64).toString("hex");
export function matches(password: string, salt: string, hash: string) {
  return (
    password.length <= 256 &&
    timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(passwordHash(password, salt), "hex"))
  );
}
export const dir = process.env.EMP_DATA_DIR || ".data";
mkdirSync(dir, { recursive: true, mode: 0o700 });
const sql = new DatabaseSync(dir + "/workspace.sqlite");
sql.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,login TEXT UNIQUE COLLATE NOCASE,name TEXT,salt TEXT,hash TEXT);
CREATE TABLE IF NOT EXISTS teams(id INTEGER PRIMARY KEY,name TEXT,owner INTEGER REFERENCES users);
CREATE TABLE IF NOT EXISTS roles(id INTEGER PRIMARY KEY,team INTEGER REFERENCES teams,name TEXT,permissions TEXT,UNIQUE(team,name),UNIQUE(team,id));
CREATE TABLE IF NOT EXISTS members(team INTEGER REFERENCES teams,user INTEGER REFERENCES users,role INTEGER,PRIMARY KEY(team,user),FOREIGN KEY(team,role) REFERENCES roles(team,id));
CREATE TABLE IF NOT EXISTS invites(team INTEGER REFERENCES teams,user INTEGER REFERENCES users,role INTEGER NOT NULL,PRIMARY KEY(team,user),FOREIGN KEY(team,role) REFERENCES roles(team,id));
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user INTEGER REFERENCES users,team INTEGER,expires INTEGER,FOREIGN KEY(team,user) REFERENCES members(team,user) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS totp_intros(
  user INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  session TEXT UNIQUE REFERENCES sessions(token) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS totp_setup(
  session TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE,
  sealed TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS totp_factors(
  user INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  sealed TEXT NOT NULL, last_counter INTEGER NOT NULL, recovery TEXT NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS totp_challenges(
  token TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES totp_factors(user) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS menus(team INTEGER REFERENCES teams,key TEXT,title TEXT,section TEXT,position INTEGER,visible INTEGER,PRIMARY KEY(team,key));
CREATE TABLE IF NOT EXISTS logs(id INTEGER PRIMARY KEY,team INTEGER REFERENCES teams,actor TEXT,event TEXT,details TEXT,at INTEGER);
CREATE INDEX IF NOT EXISTS team_log_order ON logs(team,id DESC);
CREATE TABLE IF NOT EXISTS upgrades(name TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS role_presets(role INTEGER PRIMARY KEY REFERENCES roles ON DELETE CASCADE,kind TEXT NOT NULL);
DELETE FROM menus WHERE key='apps';
UPDATE roles SET permissions=(SELECT json_group_array(value) FROM json_each(roles.permissions) WHERE value NOT IN ('apps','connect'))
WHERE EXISTS (SELECT 1 FROM json_each(roles.permissions) WHERE value IN ('apps','connect'));`);
export function run(q: string, ...args: SQLInputValue[]) {
  return Number(sql.prepare(q).run(...args).lastInsertRowid);
}
export function rows<T>(q: string, ...args: SQLInputValue[]) {
  return sql
    .prepare(q)
    .all(...args)
    .map((row) => ({ ...row })) as T[];
}
export function one<T>(q: string, ...args: SQLInputValue[]): T | undefined {
  return sql.prepare(q).get(...args) as T | undefined;
}
export function atomic<T>(fn: () => T) {
  sql.exec("BEGIN IMMEDIATE");
  try {
    const value = fn();
    sql.exec("COMMIT");
    return value;
  } catch (e) {
    sql.exec("ROLLBACK");
    throw e;
  }
}
export function log(team: number, user: string, event: string, details = "") {
  run(
    "INSERT INTO logs(team,actor,event,details,at) VALUES(?,?,?,?,?)",
    team,
    user,
    event,
    details,
    Date.now(),
  );
}
function seedRoles(t: number) {
  const defaults = [
    { kind: "admin", name: "管理员", permissions: Array.from(grants.keys()) },
    { kind: "member", name: "成员", permissions: ["overview"] },
    { kind: "audit", name: "审计员", permissions: ["overview", "logs"] },
  ];
  for (const d of defaults) {
    const existing = one<{ id: number; permissions: string }>(
      "SELECT id,permissions FROM roles WHERE team=? AND name=?",
      t,
      d.name,
    );
    // Never grant new privileges to a pre-existing role.
    if (existing && JSON.stringify(d.permissions) !== existing.permissions) continue;
    const id =
      existing?.id ??
      run(
        "INSERT INTO roles(team,name,permissions) VALUES(?,?,?)",
        t,
        d.name,
        JSON.stringify(d.permissions),
      );
    run("INSERT INTO role_presets VALUES(?,?)", id, d.kind);
  }
}
atomic(() => {
  if (one("SELECT 1 FROM upgrades WHERE name='member-management-v1'")) return;
  sql.exec(`
    ALTER TABLE members ADD COLUMN managed INTEGER NOT NULL DEFAULT 0 CHECK(managed IN (0,1));
    ALTER TABLE members ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN (0,1));
  `);
  run("INSERT INTO upgrades VALUES('member-management-v1')");
});
atomic(() => {
  if (one("SELECT 1 FROM upgrades WHERE name='member-display-name-v1'")) return;
  sql.exec("ALTER TABLE members ADD COLUMN display_name TEXT");
  run("INSERT INTO upgrades VALUES('member-display-name-v1')");
});
atomic(() => {
  if (one("SELECT 1 FROM upgrades WHERE name='totp-intro-v1'")) return;
  // Existing accounts that have already signed in should not get a first-login prompt.
  run(`INSERT OR IGNORE INTO totp_intros(user)
       SELECT u.id FROM users u JOIN logs l ON u.login=l.actor
       WHERE l.event IN ('登录','使用恢复码登录')
       UNION SELECT user FROM totp_factors`);
  run("INSERT INTO upgrades VALUES('totp-intro-v1')");
});
atomic(() => {
  if (one("SELECT name FROM upgrades WHERE name='modules-v1'")) return;
  run("UPDATE menus SET section='系统设置' WHERE key IN ('menus','logs') AND section='团队管理'");
  for (const { id } of rows<{ id: number }>("SELECT id FROM teams")) seedRoles(id);
  run("INSERT INTO upgrades VALUES('modules-v1')");
});
export function createTeam(owner: number, name: string) {
  const t = run("INSERT INTO teams(name,owner) VALUES(?,?)", name, owner);
  run("INSERT INTO members(team,user,role) VALUES(?,?,NULL)", t, owner);
  seedRoles(t);
  seedMenus(t);
  return t;
}
export function seedMenus(t: number) {
  pages.forEach(([key, title, section], index) =>
    run("INSERT INTO menus VALUES(?,?,?,?,?,1)", t, key, title, section, (index + 1) * 10),
  );
}
export function register(login: string, salt: string, hash: string) {
  const id = run(
    "INSERT INTO users(login,name,salt,hash) VALUES(?,?,?,?)",
    login,
    login,
    salt,
    hash,
  );
  const team = createTeam(id, login + " 的团队");
  log(team, login, "创建账户及团队");
  return id;
}
const { LOGIN_USER, LOGIN_HASH, LOGIN_SALT } = process.env;
if (LOGIN_USER && LOGIN_HASH && LOGIN_SALT)
  atomic(() => {
    if (!one("SELECT id FROM users WHERE login=?", LOGIN_USER))
      register(LOGIN_USER, LOGIN_SALT, LOGIN_HASH);
  });
export type User = { id: number; login: string; name: string; salt: string; hash: string };
export type Context = {
  id: number;
  login: string;
  name: string;
  memberName: string | null;
  team: number;
  owner: number;
  teamName: string;
  role: number | null;
  managed: number;
  roleName: string;
  permissions: string[];
};
export function context(token: string) {
  const row = one<Omit<Context, "permissions"> & { permissions: string }>(
    `SELECT u.id,u.login,u.name,m.display_name memberName,t.id team,t.owner,t.name teamName,m.role,m.managed,r.name roleName,r.permissions
 FROM sessions s JOIN users u ON u.id=s.user JOIN teams t ON t.id=s.team
 JOIN members m ON m.team=t.id AND m.user=u.id LEFT JOIN roles r ON r.team=t.id AND r.id=m.role
 WHERE s.token=? AND s.expires>? AND m.disabled=0`,
    token,
    Date.now(),
  );
  if (!row) return null;
  return {
    ...row,
    roleName: row.roleName || "所有者",
    permissions: JSON.parse(row.permissions || "[]") as string[],
  };
}
export const can = (c: Context, p: string) =>
  c.id === c.owner || p === "profile" || c.permissions.includes(p);
export const sessionKey = async () => digest((await cookies()).get("emp_session")?.value || "");
export function landingPage(token: string) {
  const c = context(token);
  if (!c) return null;
  return can(c, "overview") ? "/dashboard" : "/profile";
}
export async function guard(p = "profile") {
  const c = context(await sessionKey());
  if (!c) redirect("/");
  if (!can(c, p)) redirect("/profile?denied=1");
  return c;
}
export type Team = { id: number; name: string };
export type Role = Team & { permissions: string };
export type Menu = {
  key: string;
  title: string;
  section: string;
  position: number;
  visible: number;
};
export const teams = (id: number) =>
  rows<Team>(
    "SELECT t.id,t.name FROM teams t JOIN members m ON t.id=m.team WHERE m.user=? AND m.disabled=0 ORDER BY t.owner=m.user DESC,t.id",
    id,
  );
export const menus = (t: number) =>
  rows<Menu>("SELECT * FROM menus WHERE team=? ORDER BY position,key", t);
export const teamRoles = (team: number) =>
  rows<Role & { kind: string | null; count: number }>(
    `
SELECT r.id,r.name,r.permissions,p.kind,(SELECT count(*) FROM members m WHERE m.team=r.team AND m.role=r.id) AS count
FROM roles r LEFT JOIN role_presets p ON p.role=r.id WHERE r.team=?
ORDER BY CASE p.kind WHEN 'admin' THEN 1 WHEN 'member' THEN 2 WHEN 'audit' THEN 3 ELSE 4 END,r.id`,
    team,
  );
export function navigation(c: Context) {
  const groups: NavGroup[] = [];
  for (const menu of menus(c.team)) {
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
