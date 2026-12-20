// Only the one-time importer opens SQLite. Run from apps/web with the old app stopped.
require("./env.cjs");
const { DatabaseSync, backup } = require("node:sqlite");
const { Client } = require("pg");
const { createDecipheriv } = require("node:crypto");
const fs = require("node:fs"),
  path = require("node:path");
const { isDeepStrictEqual } = require("node:util");
const dry = process.argv.includes("--dry-run");
const verifyOnly = process.argv.includes("--verify");
const dir = process.env.EMP_DATA_DIR || ".data";
const tables = [
  "users",
  "teams",
  "roles",
  "members",
  "invites",
  "sessions",
  "totp_intros",
  "totp_setup",
  "totp_factors",
  "totp_challenges",
  "menus",
  "logs",
  "upgrades",
  "role_presets",
];
const serial = ["users", "teams", "roles", "logs"];
const client = new Client({ connectionString: process.env.DATABASE_URL });
const quote = (v) => '"' + v.replaceAll('"', '""') + '"';
const checked = (ok, message) => {
  if (!ok) throw Error(message);
};
function verifySecrets(db) {
  const data = db
    .prepare(
      "SELECT user,sealed FROM totp_factors UNION ALL SELECT s.user,t.sealed FROM totp_setup t JOIN sessions s ON s.token=t.session",
    )
    .all();
  if (!data.length) return;
  const key = Buffer.from(
    process.env.EMP_TOTP_KEY || fs.readFileSync(path.join(dir, "totp.key"), "utf8").trim(),
    "hex",
  );
  for (const { user, sealed } of data) {
    const bytes = Buffer.from(sealed, "base64");
    const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from("totp:" + user));
    decipher.setAuthTag(bytes.subarray(12, 28));
    decipher.update(bytes.subarray(28));
    decipher.final();
  }
}
async function main() {
  let connected = false;
  checked(
    !(dry && verifyOnly) &&
      process.argv.slice(2).every((a) => ["--dry-run", "--verify"].includes(a)),
    "导入参数无效",
  );
  const source = path.join(dir, "workspace.sqlite");
  const live = new DatabaseSync(source, { readOnly: true });
  const dest = path.join(dir, "backups", "sqlite-" + Date.now());
  fs.mkdirSync(dest, { recursive: true, mode: 0o700 });
  const file = path.join(dest, "workspace.sqlite");
  try {
    await backup(live, file);
    fs.chmodSync(file, 0o600);
  } finally {
    live.close();
  }
  console.log("SQLite snapshot", file);
  const sqlite = new DatabaseSync(file, { readOnly: true });
  try {
    checked(
      sqlite.prepare("pragma integrity_check").get().integrity_check === "ok" &&
        !sqlite.prepare("pragma foreign_key_check").get(),
      "SQLite 完整性检查失败",
    );
    const actual = sqlite
      .prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%'")
      .all()
      .map((x) => x.name);
    checked(
      isDeepStrictEqual(actual.sort(), [...tables].sort()),
      "SQLite 表结构不匹配，请先核对源版本",
    );
    verifySecrets(sqlite);
    await client.connect();
    connected = true;
    await client.query("BEGIN");
    await client.query("LOCK TABLE " + tables.map(quote).join(",") + " IN ACCESS EXCLUSIVE MODE");
    let total = 0;
    for (const table of tables) {
      if (!verifyOnly)
        checked(
          !(await client.query("SELECT 1 FROM " + quote(table) + " LIMIT 1")).rowCount,
          "目标库已有数据，已取消导入",
        );
      const cols = sqlite
        .prepare("pragma table_info(" + quote(table) + ")")
        .all()
        .map((x) => x.name);
      const to = cols.map((c) => (c === "user" ? "user_id" : c));
      const destCols = (
        await client.query(
          "select column_name from information_schema.columns where table_schema='public' and table_name=$1",
          [table],
        )
      ).rows.map((x) => x.column_name);
      checked(isDeepStrictEqual([...to].sort(), destCols.sort()), table + " 字段不匹配");
      const count = Number(sqlite.prepare("select count(*) n from " + quote(table)).get().n);
      const sqlCols = to.map(quote).join(",");
      // The primary keys are either integers or ASCII strings. Compare every field, not just counts.
      const keys = sqlite
        .prepare("pragma table_info(" + quote(table) + ")")
        .all()
        .filter((x) => x.pk)
        .sort((a, b) => a.pk - b.pk)
        .map((x) => x.name);
      const order = keys.map(quote).join(",");
      const pgOrder = keys
        .map(
          (c) =>
            quote(c === "user" ? "user_id" : c) +
            (["key", "token", "session", "name"].includes(c) ? ' COLLATE "C"' : ""),
        )
        .join(",");
      const stmt = sqlite.prepare(
        "SELECT * FROM " + quote(table) + " ORDER BY " + order + " LIMIT 500 OFFSET ?",
      );
      for (let offset = 0; offset < count; offset += 500) {
        const batch = stmt
          .all(offset)
          .map((r) =>
            cols.map((c) => (["permissions", "recovery"].includes(c) ? JSON.parse(r[c]) : r[c])),
          );
        if (!verifyOnly) {
          const params = [];
          const values = batch
            .map(
              (row) =>
                "(" +
                row
                  .map((v) => "$" + params.push(Array.isArray(v) ? JSON.stringify(v) : v))
                  .join(",") +
                ")",
            )
            .join(",");
          await client.query(
            "INSERT INTO " + quote(table) + " (" + sqlCols + ") VALUES " + values,
            params,
          );
        }
        const result = await client.query({
          rowMode: "array",
          text:
            "SELECT " +
            sqlCols +
            " FROM " +
            quote(table) +
            " ORDER BY " +
            pgOrder +
            " LIMIT 500 OFFSET " +
            offset,
        });
        const mapped = result.rows.map((row) =>
          row.map((v, i) => (result.fields[i].dataTypeID === 20 ? Number(v) : v)),
        );
        checked(isDeepStrictEqual(batch, mapped), table + " 内容核验失败");
      }
      checked(
        Number((await client.query("select count(*) n from " + quote(table))).rows[0].n) === count,
        table + " 行数不一致",
      );
      total += count;
      console.log(table, count);
    }
    if (!dry && !verifyOnly)
      for (const t of serial) {
        await client.query(
          "SELECT setval(pg_get_serial_sequence($1,'id'),COALESCE(max(id),1),max(id) IS NOT NULL) FROM " +
            quote(t),
          [t],
        );
      }
    await client.query(dry || verifyOnly ? "ROLLBACK" : "COMMIT");
    console.log(
      dry ? "Dry run rolled back" : verifyOnly ? "Verified" : "Imported",
      tables.length,
      "tables",
      total,
      "rows",
    );
  } catch (err) {
    if (connected) await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    sqlite.close();
    if (connected) await client.end();
  }
}
main().catch((err) => {
  console.error("SQLite import failed", err.code || err.message);
  process.exitCode = 1;
});
