import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { Secret, TOTP } from "otpauth";
import { and, eq, gt, inArray, lte } from "drizzle-orm";
import { digest, dir } from "./workspace";
import { db, type Reader, type Tx } from "./db";
import { challenges, factors, setups, users } from "./db/schema";

export const challengeTTL = 300;
export const challengeCookie = "emp_challenge";
export async function hasAuthenticator(user: number, conn: Reader = db) {
  return !!(await conn.select({ id: factors.user }).from(factors).where(eq(factors.user, user)))[0];
}
function encryptionKey() {
  const path = join(dir, "totp.key");
  let key = process.env.EMP_TOTP_KEY;
  if (!key) {
    key = readFileSync(path, "utf8").trim();
  }
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error("无效的二次验证加密密钥");
  return Buffer.from(key, "hex");
}

function seal(user: number, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from("totp:" + user));
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64");
}

function unseal(user: number, sealed: string) {
  const data = Buffer.from(sealed, "base64");
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), data.subarray(0, 12));
  cipher.setAAD(Buffer.from("totp:" + user));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString("utf8");
}

function authenticator(secret: string, label = "") {
  return new TOTP({ issuer: "Next Emp", label, secret, digits: 6, period: 30, algorithm: "SHA1" });
}

function verifyCounter(user: number, sealed: string, token: string, afterCounter?: number) {
  if (!/^\d{6}$/.test(token)) return null;
  const otp = authenticator(unseal(user, sealed));
  const timestamp = Date.now();
  const delta = otp.validate({ token, timestamp, window: 1, afterCounter });
  return delta === null ? null : otp.counter({ timestamp }) + delta;
}

export async function startSetup(tx: Tx, user: number, login: string, session: string) {
  const file = join(dir, "totp.key");
  if (!process.env.EMP_TOTP_KEY && !existsSync(file)) {
    if ((await tx.select({ id: factors.user }).from(factors).limit(1)).length)
      throw Error("缺少原验证器密钥");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    try {
      writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
    } catch (e) {
      if (!existsSync(file)) throw e;
    }
  }
  const key = new Secret({ size: 20 }).base32;
  const data = { sealed: seal(user, key), expires: Date.now() + 600000 };
  await tx
    .delete(setups)
    .where(
      inArray(
        setups.session,
        tx
          .select({ session: setups.session })
          .from(setups)
          .where(lte(setups.expires, Date.now()))
          .orderBy(setups.expires)
          .limit(100)
          .for("update", { skipLocked: true }),
      ),
    );
  await tx
    .insert(setups)
    .values({ session, ...data })
    .onConflictDoUpdate({ target: setups.session, set: data });
  return { key, uri: authenticator(key, login).toString() };
}
export async function finishSetup(tx: Tx, user: number, session: string, code: string) {
  const [setup] = await tx
    .select()
    .from(setups)
    .where(and(eq(setups.session, session), gt(setups.expires, Date.now())))
    .for("update");
  if (!setup) return { error: "二维码已过期，请关闭后重新开启。" };
  const counter = verifyCounter(user, setup.sealed, code);
  if (counter === null) return { error: "验证码不正确，请检查绑定的账号和手机时间。" };
  const codes = Array.from({ length: 8 }, () =>
    randomBytes(16).toString("hex").match(/.{8}/g)!.join("-"),
  );
  await tx
    .insert(factors)
    .values({ user, sealed: setup.sealed, lastCounter: counter, recovery: codes.map(digest) });
  await tx.delete(setups).where(eq(setups.session, session));
  return { codes };
}
export async function challengeUser(token: string, conn: Reader = db) {
  return (
    await conn
      .select({ id: users.id, login: users.login })
      .from(challenges)
      .innerJoin(users, eq(users.id, challenges.user))
      .where(and(eq(challenges.token, digest(token)), gt(challenges.expires, Date.now())))
  )[0];
}
export async function verifyFactor(tx: Tx, user: number, code: string) {
  const [factor] = await tx.select().from(factors).where(eq(factors.user, user)).for("update");
  if (!factor) return "expired";
  if (factor.lockedUntil > Date.now()) return "locked";
  const hashes = factor.recovery;
  const index = hashes.indexOf(digest(code.toLowerCase()));
  const counter = verifyCounter(user, factor.sealed, code, factor.lastCounter);
  if (counter === null && index === -1) {
    const locked = factor.failures >= 4;
    await tx
      .update(factors)
      .set({
        failures: locked ? 0 : factor.failures + 1,
        lockedUntil: locked ? Date.now() + 300000 : 0,
      })
      .where(eq(factors.user, user));
    return locked ? "locked" : "invalid";
  }
  if (index !== -1) hashes.splice(index, 1);
  await tx
    .update(factors)
    .set({
      lastCounter: counter ?? factor.lastCounter,
      recovery: hashes,
      failures: 0,
      lockedUntil: 0,
    })
    .where(eq(factors.user, user));
  return index !== -1 ? "recovered" : "verified";
}
