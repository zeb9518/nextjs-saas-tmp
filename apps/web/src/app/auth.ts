"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  atomic,
  context,
  digest,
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
export async function login(data: FormData) {
  const login = String(data.get("user") ?? "").trim(),
    password = String(data.get("password") ?? "");
  const signup = data.get("mode") === "register";
  if (
    !/^[A-Za-z0-9_.-]{1,64}$/.test(login) ||
    !password ||
    password.length > 256 ||
    (signup && password.length < 12)
  )
    redirect(signup ? "/?register=1&error=1" : "/?error=1");
  const token = secret(),
    ttl = 28800;
  const old = await sessionKey();
  const ok = atomic(() => {
    const existing = one<User>("SELECT * FROM users WHERE login=?", login);
    if (signup && existing) return false;
    if (!signup && (!existing || !matches(password, existing.salt, existing.hash))) return false;
    const salt = secret();
    const id = existing?.id ?? register(login, salt, passwordHash(password, salt));
    const team = teams(id)[0].id;
    run("DELETE FROM sessions WHERE expires<=? OR token=?", Date.now(), old);
    run("INSERT INTO sessions VALUES(?,?,?,?)", digest(token), id, team, Date.now() + ttl * 1000);
    log(team, login, "登录");
    return true;
  });
  if (!ok) redirect(signup ? "/?register=1&error=1" : "/?error=1");
  (await cookies()).set("emp_session", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: ttl,
    path: "/",
  });
  redirect("/dashboard");
}
export async function logout() {
  const token = await sessionKey();
  atomic(() => {
    const c = context(token);
    if (c) log(c.team, c.login, "退出登录");
    run("DELETE FROM sessions WHERE token=?", token);
  });
  (await cookies()).delete("emp_session");
  redirect("/");
}
export async function currentUser() {
  return context(await sessionKey())?.login ?? null;
}
