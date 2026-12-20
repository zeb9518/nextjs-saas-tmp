import "./env.cjs";
import { atomic, pool } from "../src/server/db";
import { register, userByLogin } from "../src/server/workspace";
import { existsSync } from "node:fs";
import { join } from "node:path";

async function seed() {
  const { LOGIN_USER: login, LOGIN_HASH: hash, LOGIN_SALT: salt } = process.env;
  if (!login || !hash || !salt) return;
  await atomic(async (tx) => {
    if (await userByLogin(login, tx)) return;
    if (existsSync(join(process.env.EMP_DATA_DIR || ".data", "workspace.sqlite")))
      throw new Error("检测到旧数据库，请先使用 db:import 完成迁移");
    await register(tx, login, salt, hash);
  });
}
seed()
  .catch(() => {
    console.error("账号初始化失败。已有 SQLite 数据时请先运行 db:import。");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
