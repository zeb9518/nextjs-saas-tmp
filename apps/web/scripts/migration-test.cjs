// A legacy snapshot with encrypted TOTP, recovery codes, pending invites and multiple batches.
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { DatabaseSync } = require("node:sqlite");
const { createCipheriv, randomBytes, createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { Client } = require("pg");
require("./test-db.cjs")(async (env) => {
  const dir = mkdtempSync(join(tmpdir(), "next-emp-import-"));
  const db = new Client({ connectionString: env.DATABASE_URL });
  try {
    const legacy = new DatabaseSync(join(dir, "workspace.sqlite"));
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", Buffer.from(env.EMP_TOTP_KEY, "hex"), iv);
    cipher.setAAD(Buffer.from("totp:7"));
    const encrypted = Buffer.concat([cipher.update("JBSWY3DPEHPK3PXP"), cipher.final()]);
    const sealed = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
    const recovery = [createHash("sha256").update(randomBytes(32)).digest("hex")];
    try {
      legacy.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,login TEXT UNIQUE COLLATE NOCASE,name TEXT,salt TEXT,hash TEXT);
CREATE TABLE IF NOT EXISTS teams(id INTEGER PRIMARY KEY,name TEXT,owner INTEGER REFERENCES users);
CREATE TABLE IF NOT EXISTS roles(id INTEGER PRIMARY KEY,team INTEGER REFERENCES teams,name TEXT,permissions TEXT,UNIQUE(team,name),UNIQUE(team,id));
CREATE TABLE IF NOT EXISTS members(team INTEGER REFERENCES teams,user INTEGER REFERENCES users,role INTEGER,PRIMARY KEY(team,user),FOREIGN KEY(team,role) REFERENCES roles(team,id));
CREATE TABLE IF NOT EXISTS invites(team INTEGER REFERENCES teams,user INTEGER REFERENCES users,role INTEGER NOT NULL,PRIMARY KEY(team,user),FOREIGN KEY(team,role) REFERENCES roles(team,id));
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user INTEGER REFERENCES users,team INTEGER,expires INTEGER,FOREIGN KEY(team,user) REFERENCES members(team,user) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS totp_intros(
  user INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  session TEXT UNIQUE REFERENCES sessions(token) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS totp_setup(
  session TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE,
  sealed TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS totp_factors(
  user INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  sealed TEXT NOT NULL, last_counter INTEGER NOT NULL, recovery TEXT NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS totp_challenges(
  token TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES totp_factors(user) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS menus(team INTEGER REFERENCES teams,key TEXT,title TEXT,section TEXT,position INTEGER,visible INTEGER,PRIMARY KEY(team,key));
CREATE TABLE IF NOT EXISTS logs(id INTEGER PRIMARY KEY,team INTEGER REFERENCES teams,actor TEXT,event TEXT,details TEXT,at INTEGER);
CREATE INDEX IF NOT EXISTS team_log_order ON logs(team,id DESC);
CREATE TABLE IF NOT EXISTS upgrades(name TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS role_presets(role INTEGER PRIMARY KEY REFERENCES roles ON DELETE CASCADE,kind TEXT NOT NULL);
ALTER TABLE members ADD COLUMN managed INTEGER NOT NULL DEFAULT 0 CHECK(managed IN (0,1));
    ALTER TABLE members ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN (0,1));
  ALTER TABLE members ADD COLUMN display_name TEXT;
    INSERT INTO users VALUES(7,'owner','原账号','salt','hash'),(12,'member','受邀者','salt','hash');
    INSERT INTO teams VALUES(15,'原团队',7);
    INSERT INTO roles VALUES(91,15,'成员','["overview","logs"]');
    INSERT INTO members VALUES(15,7,NULL,0,0,'测试姓名');
    INSERT INTO invites VALUES(15,12,91);
    INSERT INTO sessions VALUES('token',7,15,2000000000000);
    INSERT INTO totp_intros VALUES(7,NULL);
    INSERT INTO menus VALUES(15,'logs','日志','系统',1,1);
    INSERT INTO role_presets VALUES(91,'member');
    INSERT INTO upgrades VALUES('legacy');
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<501)
      INSERT INTO logs SELECT i,15,'owner','动作','详情'||i,1900000000000+i FROM n;`);
      legacy
        .prepare("INSERT INTO totp_factors VALUES(7,?,55555555,?,2,0)")
        .run(sealed, JSON.stringify(recovery));
      legacy.exec("INSERT INTO totp_challenges VALUES('challenge',7,2000000000000)");
    } finally {
      legacy.close();
    }
    function run(args = [], extra = {}) {
      return spawnSync(process.execPath, ["scripts/import-sqlite.cjs", ...args], {
        env: { ...env, EMP_DATA_DIR: dir, ...extra },
        encoding: "utf8",
      });
    }
    await db.connect();
    assert.equal(run([], { EMP_TOTP_KEY: randomBytes(32).toString("hex") }).status, 1);
    const dry = run(["--dry-run"]);
    assert.equal(dry.status, 0, dry.stderr);
    assert.equal((await db.query("SELECT count(*)::int n FROM users")).rows[0].n, 0);
    const imported = run();
    assert.equal(imported.status, 0, imported.stderr);
    const verified = run(["--verify"]);
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(run().stderr, /目标库已有数据/);
    assert.deepEqual((await db.query("SELECT sealed,recovery FROM totp_factors")).rows, [
      { sealed, recovery },
    ]);
    assert.equal(
      (
        await db.query(
          "INSERT INTO logs(team,actor,event,details,at) VALUES(15,'owner','附加','',2000000000000) RETURNING id",
        )
      ).rows[0].id,
      502,
    );
    assert.equal(run(["--verify"]).status, 1);
    console.log("SQLite migration, rollback, TOTP, sequence and overwrite guard PASS");
  } finally {
    await db.end();
    rmSync(dir, { recursive: true, force: true });
  }
}).catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
