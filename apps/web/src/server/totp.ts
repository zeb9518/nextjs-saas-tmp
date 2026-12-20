import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Secret, TOTP } from "otpauth";
import { digest, dir, one, run } from "./workspace";

export const challengeTTL = 300;
export const challengeCookie = "emp_challenge";

type Factor = {
  sealed: string;
  last_counter: number;
  recovery: string;
  failures: number;
  locked_until: number;
};

export function hasAuthenticator(user: number) {
  return !!one("SELECT 1 FROM totp_factors WHERE user=?", user);
}

// For a single-machine install, keep the encryption key outside the SQLite database.
function encryptionKey(create = false) {
  const path = join(dir, "totp.key");
  let key = process.env.EMP_TOTP_KEY;
  if (!key) {
    if (create && !existsSync(path) && !one("SELECT 1 FROM totp_factors LIMIT 1")) {
      writeFileSync(path, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
    }
    key = readFileSync(path, "utf8").trim();
  }
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error("无效的二次验证加密密钥");
  return Buffer.from(key, "hex");
}

function seal(user: number, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(true), iv);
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

// Mutations run inside the caller's BEGIN IMMEDIATE transaction.
export function startSetup(user: number, login: string, session: string) {
  const key = new Secret({ size: 20 }).base32;
  run("DELETE FROM totp_setup WHERE expires<=?", Date.now());
  run(
    "INSERT OR REPLACE INTO totp_setup(session,sealed,expires) VALUES(?,?,?)",
    session,
    seal(user, key),
    Date.now() + 600_000,
  );
  return { key, uri: authenticator(key, login).toString() };
}

export function finishSetup(user: number, session: string, code: string) {
  const setup = one<{ sealed: string }>(
    "SELECT sealed FROM totp_setup WHERE session=? AND expires>?",
    session,
    Date.now(),
  );
  if (!setup) return { error: "二维码已过期，请关闭后重新开启。" };
  const counter = verifyCounter(user, setup.sealed, code);
  if (counter === null) return { error: "验证码不正确，请检查绑定的账号和手机时间。" };

  const codes = Array.from({ length: 8 }, () =>
    randomBytes(16).toString("hex").match(/.{8}/g)!.join("-"),
  );
  run(
    "INSERT INTO totp_factors(user,sealed,last_counter,recovery) VALUES(?,?,?,?)",
    user,
    setup.sealed,
    counter,
    JSON.stringify(codes.map(digest)),
  );
  run("DELETE FROM totp_setup WHERE session=?", session);
  return { codes };
}

export function challengeUser(token: string) {
  return one<{ id: number; login: string }>(
    `SELECT u.id,u.login FROM totp_challenges c JOIN users u ON u.id=c.user
     WHERE c.token=? AND c.expires>?`,
    digest(token),
    Date.now(),
  );
}

export function verifyFactor(user: number, code: string) {
  const factor = one<Factor>("SELECT * FROM totp_factors WHERE user=?", user);
  if (!factor) return "expired";
  if (factor.locked_until > Date.now()) return "locked";

  const hashes: string[] = JSON.parse(factor.recovery);
  const index = hashes.indexOf(digest(code.toLowerCase()));
  const counter = verifyCounter(user, factor.sealed, code, factor.last_counter);
  if (counter === null && index === -1) {
    const locked = factor.failures >= 4;
    run(
      "UPDATE totp_factors SET failures=?,locked_until=? WHERE user=?",
      locked ? 0 : factor.failures + 1,
      locked ? Date.now() + 300_000 : 0,
      user,
    );
    return locked ? "locked" : "invalid";
  }
  if (index !== -1) hashes.splice(index, 1);
  run(
    "UPDATE totp_factors SET last_counter=?,recovery=?,failures=0,locked_until=0 WHERE user=?",
    counter ?? factor.last_counter,
    JSON.stringify(hashes),
    user,
  );
  return index !== -1 ? "recovered" : "verified";
}
