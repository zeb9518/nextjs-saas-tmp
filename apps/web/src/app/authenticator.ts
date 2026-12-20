"use server";

import { atomic, context, log, matches, one, run, sessionKey, type User } from "@/server/workspace";
import { finishSetup, hasAuthenticator, startSetup, verifyFactor } from "@/server/totp";

const expired = "登录已失效，请重新登录。";
const changed = "二次验证状态已变更，请刷新页面。";

export async function markIntroSeen() {
  const token = await sessionKey();
  run("UPDATE totp_intros SET session=NULL WHERE session=?", token);
}

export async function beginEnrollment() {
  const token = await sessionKey();
  return atomic(() => {
    const c = context(token);
    if (!c) return { error: expired };
    if (hasAuthenticator(c.id)) return { error: changed };
    return startSetup(c.id, c.login, token);
  });
}

export async function changeAuthenticator(
  data: FormData,
): Promise<{ error: string; field?: string } | { codes?: string[] }> {
  const token = await sessionKey();
  const code = String(data.get("code") ?? "").trim();
  const mode = data.get("mode");
  return atomic(() => {
    const c = context(token);
    if (!c) return { error: expired };
    const enabled = hasAuthenticator(c.id);
    let codes: string[] | undefined;
    if (mode === "enable" && !enabled) {
      const result = finishSetup(c.id, token, code);
      if (!result.codes) return { error: result.error, field: "code" };
      codes = result.codes;
    } else if (mode === "disable" && enabled) {
      const user = one<User>("SELECT * FROM users WHERE id=?", c.id)!;
      const password = String(data.get("password") ?? "");
      if (!matches(password, user.salt, user.hash))
        return { error: "当前密码不正确。", field: "password" };
      const outcome = verifyFactor(c.id, code);
      if (outcome === "locked") return { error: "尝试次数过多，请 5 分钟后重试。", field: "code" };
      if (outcome !== "verified" && outcome !== "recovered")
        return { error: "验证码或恢复码无效，请使用新的验证码。", field: "code" };
      run("DELETE FROM totp_factors WHERE user=?", c.id);
    } else {
      return { error: changed };
    }
    run("DELETE FROM sessions WHERE user=? AND token<>?", c.id, token);
    log(c.team, c.login, codes ? "开启二次验证" : "关闭二次验证");
    return { codes };
  });
}
