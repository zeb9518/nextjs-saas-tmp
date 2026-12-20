import "./env.cjs";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { logCount } from "../src/server/cache";

async function checkCache() {
  const offline = process.argv.includes("--offline");
  if (offline) process.env.REDIS_URL = "redis://127.0.0.1:1";
  const version = randomUUID();
  let calls = 0;
  const load = async () => ++calls;
  assert.equal(await logCount(1, version, "成员", load), 1);
  assert.equal(await logCount(1, version, "成员", load), offline ? 2 : 1);
  await logCount(1, version, "登录", load);
  await logCount(2, version, "成员", load);
  await logCount(1, version + "-new", "成员", load);
  assert.equal(calls, offline ? 5 : 4);
  console.log(offline ? "Redis fallback PASS" : "Redis hit, team isolation and revision PASS");
}
checkCache()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
