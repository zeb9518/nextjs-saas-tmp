import {
  actions,
  required,
  atomic,
  can,
  context,
  createTeam,
  grants,
  log,
  matches,
  menus,
  one,
  passwordHash,
  run,
  secret,
  sessionKey,
  seedMenus,
  type Role,
  type User,
} from "@/server/workspace";
import { NextResponse } from "next/server";
class Invalid extends Error {}
function check(ok: unknown, msg = "无权执行该操作"): asserts ok {
  if (!ok) throw new Invalid(msg);
}
export async function POST(request: Request) {
  const error = (message: string, status = 403) =>
    NextResponse.json({ error: message }, { status });
  const origin = request.headers.get("origin");
  if (!origin || new URL(request.url).protocol + "//" + request.headers.get("host") !== origin)
    return error("请求来源不正确");
  const token = await sessionKey();
  const f = await request.formData().catch(() => null);
  if (!f) return error("表单格式错误", 400);
  const raw = (k: string) => String(f.get(k) ?? "");
  const text = (k: string) => {
    const s = raw(k).trim();
    check(s.length && s.length <= 64, "请填写 1 到 64 个字符");
    return s;
  };
  const op = raw("op"),
    id = Number(raw("id"));
  try {
    const result = atomic(() => {
      const c = context(token);
      check(c, "登录已失效，请重新登录");
      const t = c.team;
      check(Number(raw("team")) === t, "当前团队已变更，请刷新页面");
      if (Object.hasOwn(required, op)) check(can(c, required[op]) && can(c, op));
      const audit = (details: string, event = actions[op]) => log(t, c.login, event, details);
      const role = (rid: number) => {
        const r = one<Role>("SELECT * FROM roles WHERE team=? AND id=?", t, rid);
        check(r);
        check(
          (JSON.parse(r.permissions) as string[]).every((p) => can(c, p)),
          "不能管理权限高于自己的角色",
        );
        return r;
      };
      switch (op) {
        case "profile":
          run("UPDATE users SET name=? WHERE id=?", text("name"), c.id);
          audit(text("name"), "更新个人资料");
          break;
        case "password": {
          const user = one<User>("SELECT * FROM users WHERE id=?", c.id)!;
          check(matches(raw("old"), user.salt, user.hash), "原密码不正确");
          const salt = secret(),
            pw = raw("password");
          check(pw.length >= 12 && pw.length <= 256, "新密码长度应为 12 至 256 个字符");
          run("UPDATE users SET salt=?,hash=? WHERE id=?", salt, passwordHash(pw, salt), c.id);
          run("DELETE FROM sessions WHERE user=? AND token<>?", c.id, token);
          audit("", "修改密码");
          break;
        }
        case "create":
        case "switch":
        case "accept": {
          const target = op === "create" ? createTeam(c.id, text("name")) : id;
          if (op === "accept") {
            const invite = one<{ role: number }>(
              "SELECT role FROM invites WHERE team=? AND user=?",
              target,
              c.id,
            );
            check(invite, "邀请不存在");
            run("INSERT INTO members VALUES(?,?,?)", target, c.id, invite.role);
            run("DELETE FROM invites WHERE team=? AND user=?", target, c.id);
          }
          check(one("SELECT 1 FROM members WHERE team=? AND user=?", target, c.id));
          run("UPDATE sessions SET team=? WHERE token=?", target, token);
          log(
            target,
            c.login,
            op === "create" ? "创建团队" : op === "switch" ? "切换团队" : "接受邀请",
          );
          return "/profile?tab=teams";
        }
        case "rename":
          run("UPDATE teams SET name=? WHERE id=?", text("name"), t);
          audit(text("name"));
          break;
        case "invite": {
          const u = one<User>("SELECT * FROM users WHERE login=?", text("login"));
          check(u, "请先让对方注册账号");
          check(
            !one("SELECT 1 FROM members WHERE team=? AND user=?", t, u.id),
            "该账号已经加入团队",
          );
          const r = role(Number(raw("role")));
          check(!one("SELECT 1 FROM invites WHERE team=? AND user=?", t, u.id), "已发出邀请");
          run("INSERT INTO invites VALUES(?,?,?)", t, u.id, r.id);
          audit(u.login + " · " + r.name);
          break;
        }
        case "assign":
        case "remove": {
          const m = one<{ login: string; role: number }>(
            "SELECT u.login,m.role FROM members m JOIN users u ON m.user=u.id WHERE m.team=? AND m.user=?",
            t,
            id,
          );
          check(m && id !== c.id && id !== c.owner);
          role(m.role);
          if (op === "remove") {
            run("DELETE FROM members WHERE team=? AND user=?", t, id);
            audit(m.login);
          } else {
            const r = role(Number(raw("role")));
            run("UPDATE members SET role=? WHERE team=? AND user=?", r.id, t, id);
            audit(m.login + " · " + r.name);
          }
          break;
        }
        case "role": {
          const perms = f.getAll("permissions").map(String);
          check(perms.every((p) => grants.has(p) && can(c, p)));
          check(text("name") !== "所有者", "该角色名已保留");
          if (id) {
            const previous = role(id);
            if (one("SELECT 1 FROM role_presets WHERE role=?", id))
              check(previous.name === text("name"), "内置角色不可改名");
            check(id !== c.role, "不可修改自己的角色");
            run(
              "UPDATE roles SET name=?,permissions=? WHERE team=? AND id=?",
              text("name"),
              JSON.stringify(perms),
              t,
              id,
            );
          } else {
            run(
              "INSERT INTO roles(team,name,permissions) VALUES(?,?,?)",
              t,
              text("name"),
              JSON.stringify(perms),
            );
          }
          audit(text("name") + " · " + perms.join(", "));
          break;
        }
        case "resetMenus": {
          check(can(c, "menus") && can(c, "menu"));
          run("DELETE FROM menus WHERE team=?", t);
          seedMenus(t);
          audit("已恢复名称、分组、顺序和显隐", "恢复默认菜单");
          break;
        }
        case "reorder": {
          check(can(c, "menus") && can(c, "menu"));
          const current = menus(t);
          check(
            raw("before") === JSON.stringify(current.map((m) => [m.key, m.section, m.position])),
            "菜单已变更，请刷新后重试",
          );
          const keys = f.getAll("keys").map(String);
          const names = new Map(current.map((m) => [m.key, m.title]));
          check(
            keys.length === current.length &&
              new Set(keys).size === current.length &&
              keys.every((k) => names.has(k)),
            "菜单顺序无效",
          );
          keys.forEach((k, i) =>
            run("UPDATE menus SET position=? WHERE team=? AND key=?", (i + 1) * 10, t, k),
          );
          audit(keys.map((k) => names.get(k)).join(" → "), "调整菜单顺序");
          break;
        }
        case "menu": {
          check(one("SELECT 1 FROM menus WHERE team=? AND key=?", t, text("key")));
          run(
            "UPDATE menus SET title=?,section=?,visible=? WHERE team=? AND key=?",
            text("title"),
            text("section"),
            +f.has("visible"),
            t,
            text("key"),
          );
          audit(
            [text("key"), text("section"), text("title"), f.has("visible") ? "显示" : "隐藏"].join(
              " · ",
            ),
          );
          break;
        }
        default:
          throw new Invalid("未知操作");
      }
      return "";
    });
    return NextResponse.json({ redirect: result });
  } catch (e) {
    if (e instanceof Invalid) return error(e.message);
    if (String(e).includes("UNIQUE")) return error("名称已存在", 409);
    throw e;
  }
}
