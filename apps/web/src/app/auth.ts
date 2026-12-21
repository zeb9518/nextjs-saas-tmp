"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  accountLimit,
  browserTokens,
  browserSessions,
  setAccounts,
  cookieOptions,
} from "@/server/accounts";
import { eq, sql } from "drizzle-orm";
import { db, atomic, pgCode, type Tx } from "@/server/db";
import { sessions, intros, challenges } from "@/server/db/schema";
import {
  context,
  digest,
  landingPage,
  log,
  matches,
  passwordHash,
  register,
  secret,
  sessionKey,
  availableTeams,
  userByLogin,
} from "@/server/workspace";
import {
  challengeCookie,
  challengeTTL,
  challengeUser,
  hasAuthenticator,
  verifyFactor,
} from "@/server/totp";

const sessionTTL = 28800;
// Expiry is enforced on every read. Clean a bounded batch outside the login transaction.
let cleanAfter = 0;
async function pruneExpired() {
  const now = Date.now();
  if (now < cleanAfter) return;
  cleanAfter = now + 60000;
  try {
    await db.execute(sql`
      WITH expired_challenges AS (
        DELETE FROM totp_challenges WHERE token IN
          (SELECT token FROM totp_challenges WHERE expires <= ${now} ORDER BY expires LIMIT 500 FOR UPDATE SKIP LOCKED)
      )
      DELETE FROM sessions WHERE token IN
        (SELECT token FROM sessions WHERE expires <= ${now} ORDER BY expires LIMIT 500 FOR UPDATE SKIP LOCKED)
    `);
  } catch {
    console.warn("过期会话清理失败，稍后重试");
  }
}

async function createSession(
  tx: Tx,
  id: number,
  team: number,
  login: string,
  token: string,
  tokens: string[],
  recovered = false,
) {
  const session = digest(token);
  const accounts = await browserSessions(tokens, tx);
  const others = accounts.filter((a) => a.id !== id);
  const expires = Date.now() + sessionTTL * 1000;
  for (const a of accounts)
    if (a.id === id) await tx.delete(sessions).where(eq(sessions.token, a.key));
  await tx.insert(sessions).values({ token: session, user: id, team, expires });
  await tx
    .insert(intros)
    .values({ user: id, session })
    .onConflictDoNothing({ target: intros.user });
  await log(tx, team, login, recovered ? "使用恢复码登录" : "登录");
  return { expires, others };
}
async function finishLogin(token: string, result: Awaited<ReturnType<typeof createSession>>) {
  const jar = await cookies();
  jar.delete(challengeCookie);
  await setAccounts({ token, expires: result.expires }, result.others);
  redirect((await landingPage(digest(token))) ?? "/");
}

export async function login(data: FormData) {
  const login = String(data.get("user") ?? "").trim(),
    password = String(data.get("password") ?? "");
  const signup = data.get("mode") === "register";
  if (!/^[A-Za-z0-9_.-]{1,64}$/.test(login)) return { field: "user", error: "请输入有效的账号" };
  if (!password || password.length > 256 || (signup && password.length < 12))
    return { field: "password", error: signup ? "密码长度应为 12 至 256 个字符" : "请输入密码" };
  const token = secret();
  const tokens = await browserTokens();
  if (tokens.length >= accountLimit && (await browserSessions(tokens)).length >= accountLimit)
    return { error: "已登录 10 个账号，请先退出一个账号。" };
  const jar = await cookies();
  const previous = digest(jar.get(challengeCookie)?.value ?? "");

  const existing = await userByLogin(login);
  const failed = signup
    ? { field: "user", error: "该账号已注册，请更换账号或直接登录" }
    : { field: "password", error: "账号或密码错误，请检查后重试" };
  if (signup ? !!existing : !existing || !(await matches(password, existing.salt, existing.hash)))
    return failed;
  const salt = secret(),
    hash = signup ? await passwordHash(password, salt) : "";
  await pruneExpired();
  const result = await atomic(async (tx) => {
    // Check password version again after the expensive asynchronous work.
    const user = signup ? await register(tx, login, salt, hash) : await userByLogin(login, tx);
    if (!user || (!signup && (user.hash !== existing?.hash || user.id !== existing.id)))
      return "failed" as const;
    const [team] = await availableTeams(user.id, tx).limit(1);
    if (!team) return "disabled";
    await tx.delete(challenges).where(eq(challenges.token, previous));
    if (!signup && (await hasAuthenticator(user.id, tx))) {
      await tx
        .insert(challenges)
        .values({ token: digest(token), user: user.id, expires: Date.now() + challengeTTL * 1000 });
      return "challenge";
    }
    return createSession(tx, user.id, team.id, user.login, token, tokens);
  }).catch((e) => {
    if (signup && pgCode(e) === "23505") return "failed" as const;
    throw e;
  });
  if (result === "disabled") return { field: "user", error: "账号已禁用，请联系团队管理员" };
  if (result === "failed") return failed;
  if (result === "challenge") {
    jar.set(challengeCookie, token, { ...cookieOptions, maxAge: challengeTTL });
    redirect("/verify");
  }
  await finishLogin(token, result);
}

export async function verifyLogin(data: FormData) {
  const challenge = (await cookies()).get(challengeCookie)?.value ?? "";
  const tokens = await browserTokens();
  if (tokens.length >= accountLimit && (await browserSessions(tokens)).length >= accountLimit)
    return { error: "已登录 10 个账号，请先退出一个账号。" };
  const token = secret();
  const code = String(data.get("code") ?? "").trim();
  const result = await atomic(async (tx) => {
    const user = await challengeUser(challenge, tx);
    if (!user) return "expired";
    const [team] = await availableTeams(user.id, tx).limit(1);
    if (!team) return "expired";
    const outcome = await verifyFactor(tx, user.id, code);
    if (outcome !== "verified" && outcome !== "recovered") return outcome;
    await tx.delete(challenges).where(eq(challenges.token, digest(challenge)));
    return createSession(tx, user.id, team.id, user.login, token, tokens, outcome === "recovered");
  });
  if (result === "expired") redirect("/?add=1&error=expired");
  if (result === "locked") return { field: "code", error: "尝试次数过多，请 5 分钟后重新登录" };
  if (result === "invalid")
    return {
      field: "code",
      error:
        code.length === 6
          ? "验证码无效或已使用，请等待下一组验证码"
          : "恢复码无效或已使用，请换一组",
    };
  await finishLogin(token, result);
}

export async function switchAccount(id: number) {
  const tokens = await browserTokens();
  const result = await atomic(async (tx) => {
    const accounts = await browserSessions(tokens, tx);
    const active = accounts.find((a) => a.id === id);
    if (!active) return null;
    const c = await context(active.key, tx);
    if (!c) return null;
    await log(tx, c.team, c.login, "切换账号");
    return { active, others: accounts.filter((a) => a.id !== id) };
  });
  if (!result) redirect("/?add=1&error=session");
  await setAccounts(result.active, result.others);
  await (await cookies()).delete(challengeCookie);
  redirect((await landingPage(result.active.key)) ?? "/");
}
export async function cancelVerification() {
  const jar = await cookies();
  await db
    .delete(challenges)
    .where(eq(challenges.token, digest(jar.get(challengeCookie)?.value ?? "")));
  jar.delete(challengeCookie);
  redirect("/");
}
export async function logout() {
  const token = await sessionKey();
  const jar = await cookies();
  await atomic(async (tx) => {
    const c = await context(token, tx);
    if (c) await log(tx, c.team, c.login, "退出登录");
    await tx.delete(sessions).where(eq(sessions.token, token));
    await tx
      .delete(challenges)
      .where(eq(challenges.token, digest(jar.get(challengeCookie)?.value ?? "")));
  });
  jar.delete("emp_session");
  jar.delete(challengeCookie);
  redirect("/");
}
