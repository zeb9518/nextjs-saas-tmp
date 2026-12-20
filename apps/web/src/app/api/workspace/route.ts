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
class Invalid extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}
function check(ok: unknown, msg = "无权执行该操作", field?: string): asserts ok {
  if (!ok) throw new Invalid(msg, field);
}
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
  try {
    const result = atomic(() => {
      const c = context(token);
      check(c, "登录已失效，请重新登录");
      const t = c.team;
      check(Number(raw("team")) === t, "当前团队已变更，请刷新页面");
      if (Object.hasOwn(required, op)) check(can(c, required[op]) && can(c, op));
      const audit = (details: string, event = actions[op]) => log(t, c.login, event, details);
      const newPassword = () => {
        const value = raw("password");
        check(
          value.length >= 12 && value.length <= 256,
          "密码长度应为 12 至 256 个字符",
          "password",
        );
        const salt = secret();
        return { salt, hash: passwordHash(value, salt) };
      };
      const role = (rid: number, field?: string) => {
        const r = one<Role>("SELECT * FROM roles WHERE team=? AND id=?", t, rid);
        check(r, "请选择有效的角色", field);
        check(
          (JSON.parse(r.permissions) as string[]).every((p) => can(c, p)),
          "不能管理权限高于自己的角色",
          field,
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
          check(matches(raw("old"), user.salt, user.hash), "当前密码不正确", "old");
          const { salt, hash } = newPassword();
          run("UPDATE users SET salt=?,hash=? WHERE id=?", salt, hash, c.id);
          run("DELETE FROM sessions WHERE user=? AND token<>?", c.id, token);
          run("DELETE FROM totp_challenges WHERE user=?", c.id);
          run("DELETE FROM totp_setup WHERE session=?", token);
          audit("", "修改密码");
          break;
        }
        case "create":
        case "switch":
        case "accept": {
          check(!c.managed || (op === "switch" && id === t), "团队账号仅可使用所属团队");
          const target = op === "create" ? createTeam(c.id, text("name")) : id;
          if (op === "accept") {
            const invite = one<{ role: number }>(
              "SELECT role FROM invites WHERE team=? AND user=?",
              target,
              c.id,
            );
            check(invite, "邀请不存在");
            run("INSERT INTO members(team,user,role) VALUES(?,?,?)", target, c.id, invite.role);
            run("DELETE FROM invites WHERE team=? AND user=?", target, c.id);
          }
          check(one("SELECT 1 FROM members WHERE team=? AND user=? AND disabled=0", target, c.id));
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
        case "addMember": {
          const login = text("login");
          check(/^[A-Za-z0-9_.-]{1,64}$/.test(login), "请输入有效的账号", "login");
          check(
            !one("SELECT 1 FROM users WHERE login=?", login),
            "账号已存在，请更换账号或邀请已有用户",
            "login",
          );
          const name = raw("name").trim() || login;
          check(name.length <= 64, "显示名称最多 64 个字符", "name");
          const r = role(Number(raw("role")), "role");
          const { salt, hash } = newPassword();
          const user = run(
            "INSERT INTO users(login,name,salt,hash) VALUES(?,?,?,?)",
            login,
            name,
            salt,
            hash,
          );
          run("INSERT INTO members(team,user,role,managed) VALUES(?,?,?,1)", t, user, r.id);
          audit(login + " · " + r.name);
          break;
        }
        case "invite": {
          const u = one<User>("SELECT * FROM users WHERE login=?", text("login"));
          check(u, "请先让对方注册账号", "login");
          check(
            !one("SELECT 1 FROM members WHERE user=? AND managed=1", u.id),
            "团队账号不能接受邀请",
            "login",
          );
          check(
            !one("SELECT 1 FROM members WHERE team=? AND user=?", t, u.id),
            "该账号已经加入团队",
            "login",
          );
          const r = role(Number(raw("role")), "role");
          check(
            !one("SELECT 1 FROM invites WHERE team=? AND user=?", t, u.id),
            "已向该账号发出邀请",
            "login",
          );
          run("INSERT INTO invites VALUES(?,?,?)", t, u.id, r.id);
          audit(u.login + " · " + r.name);
          break;
        }
        case "editMember":
        case "assign":
        case "resetPassword":
        case "unbindAuthenticator":
        case "memberStatus":
        case "remove": {
          const m = one<{
            login: string;
            name: string;
            display_name: string | null;
            role: number;
            managed: number;
            disabled: number;
          }>(
            "SELECT u.login,u.name,m.display_name,m.role,m.managed,m.disabled FROM members m JOIN users u ON m.user=u.id WHERE m.team=? AND m.user=?",
            t,
            id,
          );
          check(m && id !== c.id && id !== c.owner);
          const currentRole = role(m.role);
          if (m.managed || op === "editMember" || op === "assign") {
            check(raw("memberLogin") === m.login, "成员已变更，请刷新页面后重试");
          }
          if (m.managed) {
            check(
              !one("SELECT 1 FROM members WHERE user=? AND team<>?", id, t),
              "该账号还属于其他团队",
            );
          }
          if (op === "editMember" || op === "assign") {
            const currentName = m.display_name ?? m.name;
            const name = op === "editMember" ? text("name") : currentName;
            check(
              raw("originalName") === currentName && Number(raw("originalRole")) === m.role,
              "成员资料已变更，请刷新页面后重新编辑",
            );
            const nextRole = f.has("role") ? Number(raw("role")) : m.role;
            const changes = [m.login];
            if (nextRole !== m.role) {
              check(can(c, "assign"), "没有分配角色权限");
              const r = role(nextRole, "role");
              run("UPDATE members SET role=? WHERE team=? AND user=?", r.id, t, id);
              changes.push(currentRole.name + " → " + r.name);
            }
            if (name !== currentName) {
              if (m.managed) run("UPDATE users SET name=? WHERE id=?", name, id);
              else
                run(
                  "UPDATE members SET display_name=? WHERE team=? AND user=?",
                  name === m.name ? null : name,
                  t,
                  id,
                );
              changes.push(currentName + " → " + name);
            }
            if (changes.length > 1)
              audit(changes.join(" · "), op === "assign" ? actions.assign : "编辑成员");
          } else if (op === "resetPassword") {
            check(m.managed, "受邀账号的密码只能由本人修改");
            const { salt, hash } = newPassword();
            run("UPDATE users SET salt=?,hash=? WHERE id=?", salt, hash, id);
            run("DELETE FROM sessions WHERE user=?", id);
            run("DELETE FROM totp_challenges WHERE user=?", id);
            audit(m.login);
          } else if (op === "unbindAuthenticator") {
            check(m.managed, "受邀账号的验证器只能由本人解绑");
            // The factor owns the recovery codes and pending login challenges (ON DELETE CASCADE).
            check(
              one("DELETE FROM totp_factors WHERE user=? RETURNING user", id),
              "该成员未绑定 Google Authenticator，请刷新页面",
            );
            run("DELETE FROM sessions WHERE user=?", id);
            audit(m.login);
          } else if (op === "memberStatus") {
            const value = raw("disabled");
            check(value === "0" || value === "1", "请选择成员状态");
            const disabled = Number(value);
            check(m.disabled !== disabled, "状态已变更，请刷新页面");
            run("UPDATE members SET disabled=? WHERE team=? AND user=?", disabled, t, id);
            if (disabled) {
              run("DELETE FROM sessions WHERE team=? AND user=?", t, id);
              if (m.managed) run("DELETE FROM totp_challenges WHERE user=?", id);
            }
            audit(m.login, disabled ? "禁用成员" : "启用成员");
          } else if (op === "remove") {
            if (m.managed) check(raw("deleteAccount") === "yes", "请确认移除团队专用账号");
            run("DELETE FROM members WHERE team=? AND user=?", t, id);
            if (m.managed) run("DELETE FROM users WHERE id=?", id);
            audit(m.login);
          }
          break;
        }
        case "role": {
          const perms = f.getAll("permissions").map(String);
          check(perms.every((p) => grants.has(p) && can(c, p)));
          check(text("name") !== "所有者", "该角色名已保留", "name");
          if (id) {
            const previous = role(id);
            if (one("SELECT 1 FROM role_presets WHERE role=?", id))
              check(previous.name === text("name"), "内置角色不可改名", "name");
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
    if (e instanceof Invalid) return error(e.message, 403, e.field);
    if (String(e).includes("UNIQUE"))
      return error("名称已存在", 409, op === "role" ? "name" : undefined);
    throw e;
  }
}
