"use server";
import { and, eq, ne } from "drizzle-orm";
import { db, atomic } from "@/server/db";
import { intros, sessions, factors } from "@/server/db/schema";
import { context, log, matches, userById, sessionKey } from "@/server/workspace";
import { finishSetup, hasAuthenticator, startSetup, verifyFactor } from "@/server/totp";

const expired = "登录已失效，请重新登录。";
const changed = "二次验证状态已变更，请刷新页面。";

export async function markIntroSeen() {
  const token = await sessionKey();
  await db.update(intros).set({ session: null }).where(eq(intros.session, token));
}

export async function beginEnrollment() {
  const token = await sessionKey();
  return atomic(async (tx) => {
    const c = await context(token, tx);
    if (!c) return { error: expired };
    if (await hasAuthenticator(c.id, tx)) return { error: changed };
    return startSetup(tx, c.id, c.login, token);
  });
}

export async function changeAuthenticator(
  data: FormData,
): Promise<{ error: string; field?: string } | { codes?: string[] }> {
  const token = await sessionKey();
  const code = String(data.get("code") ?? "").trim();
  const mode = data.get("mode");
  const current = mode === "disable" ? await context(token) : null;
  const verified = current ? await userById(current.id) : null;
  if (
    verified &&
    !(await matches(String(data.get("password") ?? ""), verified.salt, verified.hash))
  )
    return { error: "当前密码不正确。", field: "password" };
  return atomic(async (tx) => {
    const c = await context(token, tx);
    if (!c) return { error: expired };
    const enabled = await hasAuthenticator(c.id, tx);
    let codes: string[] | undefined;
    if (mode === "enable" && !enabled) {
      const result = await finishSetup(tx, c.id, token, code);
      if (!result.codes) return { error: result.error, field: "code" };
      codes = result.codes;
    } else if (mode === "disable" && enabled) {
      if (!verified || verified.id !== c.id || (await userById(c.id, tx))?.hash !== verified.hash)
        return { error: expired };
      const outcome = await verifyFactor(tx, c.id, code);
      if (outcome === "locked") return { error: "尝试次数过多，请 5 分钟后重试。", field: "code" };
      if (outcome !== "verified" && outcome !== "recovered")
        return { error: "验证码或恢复码无效，请使用新的验证码。", field: "code" };
      await tx.delete(factors).where(eq(factors.user, c.id));
    } else {
      return { error: changed };
    }
    await tx.delete(sessions).where(and(eq(sessions.user, c.id), ne(sessions.token, token)));
    await log(tx, c.team, c.login, codes ? "开启二次验证" : "关闭二次验证");
    return { codes };
  });
}
