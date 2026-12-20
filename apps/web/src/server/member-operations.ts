import { eq, and, ne } from "drizzle-orm";
import * as s from "./db/schema";
import { type Tx } from "./db";
import { can, log, actions, type Context, userByLogin } from "./workspace";

export class Invalid extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}
export function check(ok: unknown, msg = "无权执行该操作", field?: string): asserts ok {
  if (!ok) throw new Invalid(msg, field);
}
export async function permittedRole(tx: Tx, c: Context, id: number, field?: string) {
  check(Number.isSafeInteger(id) && id > 0 && id <= 2147483647, "请选择有效的角色", field);
  const [r] = await tx
    .select()
    .from(s.roles)
    .where(and(eq(s.roles.team, c.team), eq(s.roles.id, id)));
  check(r, "请选择有效的角色", field);
  check(
    r.permissions.every((p) => can(c, p)),
    "不能管理权限高于自己的角色",
    field,
  );
  return r;
}
export type Credentials = { hash: string; salt: string };
export type Fields = {
  raw: (k: string) => string;
  text: (k: string) => string;
  op: string;
  id: number;
};
export async function changeMember(
  tx: Tx,
  c: Context,
  { raw, text, op, id }: Fields,
  password?: Credentials,
) {
  const { users: u, members: m, sessions, invites } = s;
  const team = c.team;
  const audit = (details: string, event = actions[op]) => log(tx, team, c.login, event, details);
  const role = () => permittedRole(tx, c, Number(raw("role")), "role");
  if (op === "addMember") {
    const login = text("login");
    check(/^[A-Za-z0-9_.-]{1,64}$/.test(login), "请输入有效的账号", "login");
    check(!(await userByLogin(login, tx)), "账号已存在，请更换账号或邀请已有用户", "login");
    const name = raw("name").trim() || login;
    check(name.length <= 64, "显示名称最多 64 个字符", "name");
    const r = await role();
    check(password);
    const [created] = await tx
      .insert(u)
      .values({ login, name, ...password })
      .returning({ id: u.id });
    await tx.insert(m).values({ team, user: created.id, role: r.id, managed: 1 });
    await audit(login + " · " + r.name);
    return;
  }
  if (op === "invite") {
    const user = await userByLogin(text("login"), tx);
    check(user, "请先让对方注册账号", "login");
    const memberships = await tx
      .select({ team: m.team, managed: m.managed })
      .from(m)
      .where(eq(m.user, user.id));
    check(!memberships.some((x) => x.managed), "团队账号不能接受邀请", "login");
    check(!memberships.some((x) => x.team === team), "该账号已经加入团队", "login");
    const r = await role();
    const added = await tx
      .insert(invites)
      .values({ team, user: user.id, role: r.id })
      .onConflictDoNothing()
      .returning();
    check(added.length, "已向该账号发出邀请", "login");
    await audit(user.login + " · " + r.name);
    return;
  }
  check(id !== c.id && id !== c.owner);
  const target = and(eq(m.team, team), eq(m.user, id));
  const [person] = await tx
    .select({
      login: u.login,
      name: u.name,
      displayName: m.displayName,
      role: m.role,
      managed: m.managed,
      disabled: m.disabled,
    })
    .from(m)
    .innerJoin(u, eq(u.id, m.user))
    .where(target)
    .for("update");
  check(person && person.role);
  const currentRole = await permittedRole(tx, c, person.role);
  if (person.managed || op === "editMember" || op === "assign")
    check(raw("memberLogin") === person.login, "成员已变更，请刷新页面后重试");
  if (person.managed) {
    const other = await tx
      .select({ id: m.team })
      .from(m)
      .where(and(eq(m.user, id), ne(m.team, team)))
      .limit(1);
    check(!other.length, "该账号还属于其他团队");
  }
  switch (op) {
    case "editMember":
    case "assign": {
      const currentName = person.displayName ?? person.name;
      const name = op === "editMember" ? text("name") : currentName;
      check(
        raw("originalName") === currentName && Number(raw("originalRole")) === person.role,
        "成员资料已变更，请刷新页面后重新编辑",
      );
      const changes = [person.login];
      if (raw("role") && Number(raw("role")) !== person.role) {
        check(can(c, "assign"), "没有分配角色权限");
        const r = await role();
        await tx.update(m).set({ role: r.id }).where(target);
        changes.push(currentRole.name + " → " + r.name);
      }
      if (name !== currentName) {
        if (person.managed) await tx.update(u).set({ name }).where(eq(u.id, id));
        else
          await tx
            .update(m)
            .set({ displayName: name === person.name ? null : name })
            .where(target);
        changes.push(currentName + " → " + name);
      }
      if (changes.length > 1)
        await audit(changes.join(" · "), op === "assign" ? actions.assign : "编辑成员");
      return;
    }
    case "resetPassword":
      check(person.managed && password, "受邀账号的密码只能由本人修改");
      await tx.update(u).set(password).where(eq(u.id, id));
      await tx.delete(sessions).where(eq(sessions.user, id));
      await tx.delete(s.challenges).where(eq(s.challenges.user, id));
      break;
    case "unbindAuthenticator": {
      check(person.managed, "受邀账号的验证器只能由本人解绑");
      const removed = await tx
        .delete(s.factors)
        .where(eq(s.factors.user, id))
        .returning({ id: s.factors.user });
      check(removed.length, "该成员未绑定 Google Authenticator，请刷新页面");
      await tx.delete(sessions).where(eq(sessions.user, id));
      break;
    }
    case "memberStatus": {
      const value = raw("disabled");
      check(value === "0" || value === "1", "请选择成员状态");
      const disabled = Number(value);
      check(disabled !== person.disabled, "状态已变更，请刷新页面");
      await tx.update(m).set({ disabled }).where(target);
      if (disabled) {
        await tx.delete(sessions).where(and(eq(sessions.team, team), eq(sessions.user, id)));
        if (person.managed) await tx.delete(s.challenges).where(eq(s.challenges.user, id));
      }
      await audit(person.login, disabled ? "禁用成员" : "启用成员");
      return;
    }
    case "remove":
      if (person.managed) check(raw("deleteAccount") === "yes", "请确认移除团队专用账号");
      await tx.delete(m).where(target);
      if (person.managed) await tx.delete(u).where(eq(u.id, id));
      break;
    default:
      throw new Invalid("未知操作");
  }
  await audit(person.login);
}
