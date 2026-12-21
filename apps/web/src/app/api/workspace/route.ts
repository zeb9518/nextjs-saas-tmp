import { and, eq, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { atomic, pgCode } from "@/server/db";
import * as s from "@/server/db/schema";
import {
  changeMember,
  permittedRole,
  Invalid,
  check,
  type Credentials,
} from "@/server/member-operations";
import {
  actions,
  required,
  can,
  context,
  createTeam,
  grants,
  log,
  matches,
  menus,
  passwordHash,
  secret,
  sessionKey,
  seedMenus,
  userById,
  type Context,
} from "@/server/workspace";
export async function POST(request: Request) {
  const error = (message: string, status = 403, field?: string) =>
    NextResponse.json({ error: message, field }, { status });
  const origin = request.headers.get("origin");
  if (!origin || new URL(request.url).protocol + "//" + request.headers.get("host") !== origin)
    return error("请求来源不正确");
  const token = await sessionKey();
  const f = await request.formData().catch(() => null);
  if (!f) return error("表单格式错误", 400);
  const raw = (k: string) => String(f.get(k) ?? "");
  const text = (k: string) => {
    const s = raw(k).trim();
    check(s.length && s.length <= 64, "请填写 1 到 64 个字符", k);
    return s;
  };
  const op = raw("op"),
    id = Number(raw("id"));

  function authorize(c: Context | null): asserts c is Context {
    check(c, "登录已失效，请重新登录");
    check(
      !f?.has("expectedLogin") || raw("expectedLogin") === c.login,
      "当前账号已变更，请刷新页面",
    );
    check(Number(raw("team")) === c.team, "当前团队已变更，请刷新页面");
    if (Object.hasOwn(required, op)) check(can(c, required[op]) && can(c, op));
  }
  try {
    check(Number.isSafeInteger(id) && id >= 0 && id <= 2147483647, "无效的编号");
    let password: Credentials | undefined;
    let previousHash: string | undefined;
    if (["password", "addMember", "resetPassword"].includes(op)) {
      const actor = await context(token);
      authorize(actor);
      if (op === "password") {
        const u = await userById(actor.id);
        check(u && (await matches(raw("old"), u.salt, u.hash)), "当前密码不正确", "old");
        previousHash = u.hash;
      }
      const value = raw("password");
      check(value.length >= 12 && value.length <= 256, "密码长度应为 12 至 256 个字符", "password");
      const salt = secret();
      password = { salt, hash: await passwordHash(value, salt) };
    }
    const result = await atomic(async (tx) => {
      const c = await context(token, tx);
      authorize(c);
      const team = c.team;
      const audit = (details: string, event = actions[op]) =>
        log(tx, team, c.login, event, details);
      if (required[op] === "members") {
        await changeMember(tx, c, { text, raw, op, id }, password);
        return "";
      }
      switch (op) {
        case "profile":
          await tx
            .update(s.users)
            .set({ name: text("name") })
            .where(eq(s.users.id, c.id));
          await audit(text("name"), "更新个人资料");
          break;
        case "password": {
          check(password && previousHash);
          const updated = await tx
            .update(s.users)
            .set(password)
            .where(and(eq(s.users.id, c.id), eq(s.users.hash, previousHash)))
            .returning({ id: s.users.id });
          check(updated.length, "密码已更改，请重新输入", "old");
          await tx
            .delete(s.sessions)
            .where(and(eq(s.sessions.user, c.id), ne(s.sessions.token, token)));
          await tx.delete(s.challenges).where(eq(s.challenges.user, c.id));
          await tx.delete(s.setups).where(eq(s.setups.session, token));
          await audit("", "修改密码");
          break;
        }
        case "create":
        case "switch":
        case "accept": {
          check(!c.managed || (op === "switch" && id === team), "团队账号仅可使用所属团队");
          const target = op === "create" ? await createTeam(tx, c.id, text("name")) : id;
          if (op === "accept") {
            const [invite] = await tx
              .delete(s.invites)
              .where(and(eq(s.invites.team, target), eq(s.invites.user, c.id)))
              .returning();
            check(invite, "邀请不存在");
            await tx.insert(s.members).values(invite);
          }
          const [m] = await tx
            .select({ id: s.members.user })
            .from(s.members)
            .where(
              and(eq(s.members.team, target), eq(s.members.user, c.id), eq(s.members.disabled, 0)),
            );
          check(m);
          await tx.update(s.sessions).set({ team: target }).where(eq(s.sessions.token, token));
          await log(
            tx,
            target,
            c.login,
            op === "create" ? "创建团队" : op === "switch" ? "切换团队" : "接受邀请",
          );
          return "/profile?tab=teams";
        }
        case "rename":
          await tx
            .update(s.teams)
            .set({ name: text("name") })
            .where(eq(s.teams.id, team));
          await audit(text("name"));
          break;
        case "role": {
          const permissions = [...new Set(f.getAll("permissions").map(String))];
          check(permissions.every((p) => grants.has(p) && can(c, p)));
          const name = text("name");
          check(name !== "所有者", "该角色名已保留", "name");
          if (id) {
            const previous = await permittedRole(tx, c, id);
            const [preset] = await tx.select().from(s.presets).where(eq(s.presets.role, id));
            if (preset) check(previous.name === name, "内置角色不可改名", "name");
            check(id !== c.role, "不可修改自己的角色");
            await tx
              .update(s.roles)
              .set({ name, permissions })
              .where(and(eq(s.roles.team, team), eq(s.roles.id, id)));
          } else await tx.insert(s.roles).values({ name, permissions, team });
          await audit(name + " · " + permissions.join(", "));
          break;
        }
        case "resetMenus":
          check(can(c, "menus") && can(c, "menu"));
          await tx.delete(s.menus).where(eq(s.menus.team, team));
          await seedMenus(tx, team);
          await audit("已恢复名称、分组、顺序和显隐", "恢复默认菜单");
          break;
        case "reorder": {
          check(can(c, "menus") && can(c, "menu"));
          const current = await menus(team, tx);
          check(
            raw("before") === JSON.stringify(current.map((m) => [m.key, m.section, m.position])),
            "菜单顺序已变更，请刷新页面后重试",
          );
          const keys = f.getAll("keys").map(String);
          const names = new Map(current.map((m) => [m.key, m.title]));
          check(
            keys.length === current.length &&
              new Set(keys).size === keys.length &&
              keys.every((k) => names.has(k)),
            "菜单顺序无效",
          );
          for (const [i, key] of keys.entries())
            await tx
              .update(s.menus)
              .set({ position: i + 1 })
              .where(and(eq(s.menus.team, team), eq(s.menus.key, key)));
          await audit(keys.map((k) => names.get(k)).join(" → "), "调整菜单顺序");
          break;
        }
        case "menu": {
          const key = text("key"),
            title = text("title"),
            section = text("section"),
            visible = Number(f.has("visible"));
          const updated = await tx
            .update(s.menus)
            .set({ title, section, visible })
            .where(and(eq(s.menus.team, team), eq(s.menus.key, key)))
            .returning();
          check(updated.length);
          await audit([key, section, title, visible ? "显示" : "隐藏"].join(" · "));
          break;
        }
        default:
          throw new Invalid("未知操作");
      }
      return "";
    });
    return NextResponse.json({ redirect: result });
  } catch (e) {
    if (e instanceof Invalid) return error(e.message, 403, e.field);
    if (pgCode(e) === "23505") return error("名称已存在", 409, op === "role" ? "name" : "login");
    if (["40001", "40P01", "23503"].includes(pgCode(e) ?? ""))
      return error("数据已变更，请刷新后重试", 409);
    throw e;
  }
}
