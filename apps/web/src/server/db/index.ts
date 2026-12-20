import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globals = globalThis as typeof globalThis & { empPool?: Pool };
function makePool() {
  if (!process.env.DATABASE_URL) throw Error("缺少 DATABASE_URL，请先运行 npm run db:setup");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    application_name: "next-emp",
  });
  pool.on("error", () => console.error("PostgreSQL 连接中断"));
  return pool;
}
export const pool = (globals.empPool ??= makePool());
export const db = drizzle(pool, { schema });
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Reader = typeof db | Tx;
export function pgCode(error: unknown) {
  if (!(error instanceof Error)) return;
  const cause = error.cause ?? error;
  return typeof cause === "object" && cause && "code" in cause ? String(cause.code) : undefined;
}
// A conflicting role/session change must re-run the permission checks in a fresh snapshot.
export async function atomic<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction(fn, { isolationLevel: "serializable" });
    } catch (e) {
      if (attempt >= 3 || !["40001", "40P01"].includes(pgCode(e) ?? "")) throw e;
      await new Promise((resolve) => setTimeout(resolve, 10 * (attempt + 1) + Math.random() * 20));
    }
  }
}
