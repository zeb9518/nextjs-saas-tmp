// Run against a disposable database created by test-db.cjs after a production build.
const { spawn } = require("node:child_process");
const { Client } = require("pg");
const { chromium } = require("playwright-core");
const { once } = require("node:events");
const { randomBytes } = require("node:crypto");
const { gzipSync } = require("node:zlib");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const port = 3379,
  host = "http://127.0.0.1:" + port;
const rounded = (x) => Math.round(x * 1000) / 1000,
  med = (a) => rounded(a.sort((x, y) => x - y)[Math.floor(a.length / 2)]);
require("./test-db.cjs")(async (env) => {
  const dir = mkdtempSync(join(tmpdir(), "nextemp-bench-"));
  const db = new Client({ connectionString: env.DATABASE_URL });
  const server = spawn(
    process.execPath,
    [require.resolve("next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)],
    { env: { ...env, EMP_DATA_DIR: dir }, stdio: ["ignore", "pipe", "inherit"] },
  );
  const exited = once(server, "exit");
  const results = { node: process.version, measurements: [] };
  let browser;
  try {
    await db.connect();
    await new Promise((resolve, reject) => {
      server.stdout.on("data", (d) => {
        if (d.toString().includes("Ready in")) resolve();
      });
      exited.then(() => reject(new Error("test server exited")));
    });
    browser = await chromium.launch({ channel: "chrome" });
    const p = await browser.newPage();
    p.setDefaultTimeout(10000);
    await p.goto(host + "/?register=1");
    await p.fill("[name=user]", "benchmark_owner");
    const password = randomBytes(22).toString("hex");
    await p.fill("[name=password]", password);
    await p.click("button[type=submit]");
    await p.waitForURL("**/dashboard");
    await p.getByRole("button", { name: "暂时跳过" }).click();
    await p.getByRole("dialog").waitFor({ state: "detached" });

    const team = (
      await db.query(
        "select id from teams where owner=(select id from users where login='benchmark_owner')",
      )
    ).rows[0].id;
    const role = (await db.query("select id from roles where team=$1 and name='成员'", [team]))
      .rows[0].id;
    const session = (await p.context().cookies()).find((x) => x.name === "emp_session").value;
    results.browser = browser.version();
    async function measureHTTP() {
      const t = performance.now();
      const res = await fetch(host + "/team/members", {
        headers: { cookie: "emp_session=" + session, "accept-encoding": "identity" },
        redirect: "manual",
      });
      const payload = Buffer.from(await res.arrayBuffer());
      const end = performance.now();
      if (res.status !== 200 || !payload.includes("employee0002"))
        throw Error("member page status " + res.status);
      return { ms: end - t, payload };
    }
    let total = 1;
    for (const n of [10, 100, 500, 1000]) {
      await db.query(
        `WITH added AS (INSERT INTO users(login,name,salt,hash)
 SELECT 'employee'||lpad(i::text,4,'0'),'员工 '||i,'fixture','fixture' FROM generate_series($1::integer,$2::integer) i RETURNING id)
 INSERT INTO members(team,user_id,role,managed) SELECT $3,id,$4,1 FROM added`,
        [total + 1, n, team, role],
      );
      total = n;
      const samplesDOM = [];
      let tags = 0;
      for (let iter = 0; iter < 4; iter++) {
        await p.goto(host + "/team/members", { waitUntil: "load", timeout: 40000 });
        await p.waitForFunction(
          () => performance.getEntriesByType("navigation")[0].loadEventEnd > 0,
        );
        const stats = await p.evaluate(() => ({
          load: performance.getEntriesByType("navigation")[0].loadEventEnd,
          elements: document.getElementsByTagName("*").length,
        }));
        if (iter) samplesDOM.push(stats.load);
        tags = stats.elements;
      }
      const loadms = med(samplesDOM);
      await measureHTTP();
      const samples = [];
      let bytes;
      for (let i = 0; i < 5; i++) {
        const { ms, payload } = await measureHTTP();
        samples.push(ms);
        bytes = payload;
      }
      const row = {
        members: n,

        loadms,
        tags,
        fullms: med(samples),
        htmlKiB: rounded(bytes.length / 1024),
        gzipKiB: rounded(gzipSync(bytes).length / 1024),
      };
      console.error(row);
      results.measurements.push(row);
    }

    await p.goto(host + "/team/members");
    assert.equal(await p.locator("tbody tr").count(), 20);
    await p.getByRole("link", { name: "下一页" }).click();
    await p.getByText("第 2 / 50 页", { exact: true }).waitFor();
    await p.getByLabel("搜索成员").fill("employee0876");
    await p.getByRole("button", { name: "搜索", exact: true }).click();
    await p.getByText("员工 876", { exact: true }).waitFor();
    assert.equal(await p.locator("tbody tr").count(), 1);
    await db.query(
      `insert into logs(team,actor,event,details,at) select $1,'owner','编辑成员','employee'||i||' · 成员 → 审计员',$2 from generate_series(1,100000) i`,
      [team, Date.now()],
    );
    await db.query("ANALYZE logs");
    await p.goto(host + "/system/logs?q=" + encodeURIComponent("未匹配的关键词"));
    await p.getByText("暂无匹配的记录").waitFor();
    await p.goto(host + "/system/logs?q=employee99994");
    await p.getByText(/employee99994/).waitFor();
    await p.reload();
    await p.getByText(/employee99994/).waitFor();
    await p.goto(host + "/system/logs?size=10&page=999999");
    await p.getByText("创建账户及团队", { exact: true }).waitFor();
    await p.getByRole("link", { name: "上一页" }).click();
    await p.getByText("第 10000 / 10001 页", { exact: true }).waitFor();
    assert.equal(await p.locator("tbody tr").count(), 10);
    // Keep the 1000 member page comparable with the original benchmark, then scale up for SQL tests.
    await db.query(
      `INSERT INTO roles(team,name,permissions)
 SELECT $1,'角色'||i,'[]'::jsonb FROM generate_series(1,97) i`,
      [team],
    );
    await db.query(
      `WITH added AS (INSERT INTO users(login,name,salt,hash)
 SELECT 'large'||i,'新员工'||i,'fixture','fixture' FROM generate_series(1001,10000) i RETURNING id)
 INSERT INTO members(team,user_id,role,managed) SELECT $1,id,(id%100)+1,1 FROM added`,
      [team],
    );
    await db.query("ANALYZE members; ANALYZE roles;");
    async function timeQuery(query, values) {
      const times = [];
      await db.query(query, values);
      for (let n = 0; n < 7; n++) {
        const start = performance.now();
        await db.query(query, values);
        times.push(performance.now() - start);
      }
      const explain = await db.query("EXPLAIN " + query, values);
      return {
        ms: med(times),
        indexes: explain.rows
          .map((x) => x["QUERY PLAN"].match(/Index (?:Only )?Scan (?:using |on )(\w+)/)?.[1])
          .filter(Boolean),
      };
    }
    results.roleCounts = await timeQuery(
      `SELECT r.id,(SELECT count(*)::int FROM members WHERE team=r.team AND role=r.id) FROM roles r WHERE r.team=$1`,
      [team],
    );
    results.logMiss = await timeQuery(
      `SELECT count(*) FROM logs WHERE team=$1 AND lower(actor || ' ' || event || ' ' || details) LIKE lower($2)`,
      [team, "%未匹配的关键词%"],
    );
    // Concurrent password checks must not block reads or allow two password updates.
    const logins = await Promise.all(
      Array.from({ length: 4 }, async () => {
        const page = await browser.newPage();
        page.setDefaultTimeout(10000);
        await page.goto(host);
        await page.fill("[name=user]", "benchmark_owner");
        await page.fill("[name=password]", password);
        return page;
      }),
    );
    const reads = [];
    await Promise.all([
      ...logins.map(async (page) => {
        await page.click("button[type=submit]");
        await page.waitForURL("**/dashboard");
      }),
      (async () => {
        for (let i = 0; i < 20; i++) reads.push((await measureHTTP()).ms);
      })(),
    ]);
    results.readP95DuringLogin = rounded(reads.sort((a, b) => a - b)[18]);
    const changes = await Promise.all(
      logins.slice(0, 2).map((page) =>
        page.evaluate(
          async (fields) => {
            const body = new FormData();
            for (const [key, value] of Object.entries(fields)) body.append(key, value);
            return (await fetch("/api/workspace", { method: "POST", body })).status;
          },
          {
            op: "password",
            team: String(team),
            old: password,
            password: randomBytes(22).toString("hex"),
          },
        ),
      ),
    );
    assert.deepEqual(changes.sort(), [200, 403]);
    assert.equal((await db.query("SELECT count(*)::int n FROM sessions")).rows[0].n, 1);
    results.concurrentPasswordChanges = "PASS";
    console.log(JSON.stringify(results));
  } finally {
    await browser?.close();
    await db.end();
    server.kill();
    const timer = setTimeout(() => server.kill("SIGKILL"), 5000);
    await exited;
    clearTimeout(timer);
    rmSync(dir, { recursive: true, force: true });
  }
}).catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
