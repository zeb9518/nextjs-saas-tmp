import { existsSync, writeFileSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { parseEnv } from "node:util";

const secret = () => randomBytes(32).toString("hex");
const create = (path, content) => writeFileSync(path, content, { flag: "wx", mode: 0o600 });
if (!existsSync(".env")) {
  create(
    ".env",
    `POSTGRES_PASSWORD=${secret()}
REDIS_PASSWORD=${secret()}
POSTGRES_PORT=55432
REDIS_PORT=56379
`,
  );
}
const env = parseEnv(readFileSync(".env", "utf8"));
if (!env.POSTGRES_PASSWORD || !env.REDIS_PASSWORD)
  throw Error("请在根目录 .env 补充 POSTGRES_PASSWORD 与 REDIS_PASSWORD");
const pg =
  "postgresql://next_emp:" +
  encodeURIComponent(env.POSTGRES_PASSWORD) +
  "@127.0.0.1:" +
  (env.POSTGRES_PORT || 55432) +
  "/next_emp";
const redis =
  "redis://:" +
  encodeURIComponent(env.REDIS_PASSWORD) +
  "@127.0.0.1:" +
  (env.REDIS_PORT || 56379) +
  "/0";
if (!existsSync("apps/web/.env"))
  create("apps/web/.env", "DATABASE_URL=" + pg + "\nREDIS_URL=" + redis + "\n");
else {
  const web = parseEnv(readFileSync("apps/web/.env", "utf8"));
  if (web.DATABASE_URL !== pg || web.REDIS_URL !== redis)
    throw Error("apps/web/.env 与 Compose 连接配置不同，已保留原文件");
}
