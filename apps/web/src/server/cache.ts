import Redis from "ioredis";
import { createHash } from "node:crypto";

const state = globalThis as typeof globalThis & { empRedis?: Redis; empRetryAt?: number };
function cache() {
  const url = process.env.REDIS_URL;
  if (!url || (state.empRetryAt ?? 0) > Date.now()) return;
  if (!state.empRedis) {
    const redis = new Redis(url, {
      connectTimeout: 400,
      commandTimeout: 300,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
      lazyConnect: true,
    });
    redis.on("error", () => {
      state.empRetryAt = Date.now() + 10000;
    });
    redis.on("end", () => {
      if (state.empRedis === redis) state.empRedis = undefined;
    });
    state.empRedis = redis;
  }
  return state.empRedis;
}
// Only cache counts. Permissions, result rows and session revocation always read PostgreSQL.
export async function logCount(
  team: number,
  revision: string,
  query: string,
  load: () => Promise<number>,
) {
  const hash = createHash("sha256")
    .update([process.env.DATABASE_URL, team, revision, query].join("\0"))
    .digest("hex");
  const key = "next-emp:v1:logs:" + team + ":" + hash;
  let redis: Redis | undefined;
  try {
    redis = cache();
    const hit = await redis?.get(key);
    if (hit && /^\d+$/.test(hit) && Number.isSafeInteger(Number(hit))) return Number(hit);
  } catch {
    redis = undefined;
  }
  const count = await load();
  if (redis) await redis.set(key, String(count), "EX", 30).catch(() => {});
  return count;
}
