"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  atomic,
  context,
  digest,
  landingPage,
  log,
  matches,
  one,
  passwordHash,
  register,
  run,
  secret,
  sessionKey,
  teams,
  type User,
} from "@/server/workspace";
import {
  challengeCookie,
  challengeTTL,
  challengeUser,
  hasAuthenticator,
  verifyFactor,
} from "@/server/totp";

const sessionTTL = 28800;
const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
} as const;

function createSession(
  id: number,
  team: number,
  login: string,
  token: string,
  old: string,
  recovered = false,
) {
  const session = digest(token);
  run("DELETE FROM sessions WHERE expires<=? OR token=?", Date.now(), old);
  run("INSERT INTO sessions VALUES(?,?,?,?)", session, id, team, Date.now() + sessionTTL * 1000);
  run(
    "INSERT INTO totp_intros(user,session) VALUES(?,?) ON CONFLICT(user) DO NOTHING",
    id,
    session,
  );
  log(team, login, recovered ? "使用恢复码登录" : "登录");
}

async function finishLogin(token: string) {
  const jar = await cookies();
  jar.delete(challengeCookie);
  jar.set("emp_session", token, { ...cookieOptions, maxAge: sessionTTL });
  redirect(landingPage(digest(token)) ?? "/");
}

export async function login(data: FormData) {
  const login = String(data.get("user") ?? "").trim(),
    password = String(data.get("password") ?? "");
  const signup = data.get("mode") === "register";
  if (!/^[A-Za-z0-9_.-]{1,64}$/.test(login)) return { field: "user", error: "请输入有效的账号" };
  if (!password || password.length > 256 || (signup && password.length < 12))
    return { field: "password", error: signup ? "密码长度应为 12 至 256 个字符" : "请输入密码" };
  const token = secret();
  const old = await sessionKey();
  const jar = await cookies();
  const previous = digest(jar.get(challengeCookie)?.value ?? "");
  const result = atomic(() => {
    const existing = one<User>("SELECT * FROM users WHERE login=?", login);
    if (signup && existing) return "failed";
    if (!signup && (!existing || !matches(password, existing.salt, existing.hash))) return "failed";
    const salt = secret();
    const id = existing?.id ?? register(login, salt, passwordHash(password, salt));
    const team = teams(id)[0];
    if (!team) return "disabled";
    run("DELETE FROM totp_challenges WHERE expires<=? OR token=?", Date.now(), previous);
    if (existing && hasAuthenticator(existing.id)) {
      run(
        "INSERT INTO totp_challenges(token,user,expires) VALUES(?,?,?)",
        digest(token),
        existing.id,
        Date.now() + challengeTTL * 1000,
      );
      return "challenge";
    }
    createSession(id, team.id, existing?.login ?? login, token, old);
    return "ok";
  });
  if (result === "disabled") return { field: "user", error: "账号已禁用，请联系团队管理员" };
  if (result === "failed")
    return signup
      ? { field: "user", error: "该账号已注册，请更换账号或直接登录" }
      : { field: "password", error: "账号或密码错误，请检查后重试" };
  if (result === "challenge") {
    jar.set(challengeCookie, token, { ...cookieOptions, maxAge: challengeTTL });
    redirect("/verify");
  }
  await finishLogin(token);
}

export async function verifyLogin(data: FormData) {
  const challenge = (await cookies()).get(challengeCookie)?.value ?? "";
  const old = await sessionKey();
  const token = secret();
  const code = String(data.get("code") ?? "").trim();
  const result = atomic(() => {
    const user = challengeUser(challenge);
    if (!user) return "expired";
    const team = teams(user.id)[0];
    if (!team) return "expired";
    const outcome = verifyFactor(user.id, code);
    if (outcome !== "verified" && outcome !== "recovered") return outcome;
    run("DELETE FROM totp_challenges WHERE token=?", digest(challenge));
    createSession(user.id, team.id, user.login, token, old, outcome === "recovered");
    return "ok";
  });
  if (result === "expired") redirect("/?error=expired");
  if (result === "locked") return { field: "code", error: "尝试次数过多，请 5 分钟后重新登录" };
  if (result === "invalid")
    return {
      field: "code",
      error:
        code.length === 6
          ? "验证码无效或已使用，请等待下一组验证码"
          : "恢复码无效或已使用，请换一组",
    };
  await finishLogin(token);
}

export async function logout() {
  const token = await sessionKey();
  const jar = await cookies();
  atomic(() => {
    const c = context(token);
    if (c) log(c.team, c.login, "退出登录");
    run("DELETE FROM sessions WHERE token=?", token);
    run("DELETE FROM totp_challenges WHERE token=?", digest(jar.get(challengeCookie)?.value ?? ""));
  });
  jar.delete("emp_session");
  jar.delete(challengeCookie);
  redirect("/");
}
