require("./env.cjs");
const { Client } = require("pg");
const { randomBytes } = require("node:crypto");
const { execFileSync } = require("node:child_process");

module.exports = async function testDatabase(fn) {
  const name = "next_emp_test_" + randomBytes(10).toString("hex");
  const control = new Client({ connectionString: process.env.DATABASE_URL });
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = "/" + name;
  await control.connect();
  try {
    await control.query("CREATE DATABASE " + name);
    try {
      const env = {
        ...process.env,
        DATABASE_URL: url.href,
        EMP_TOTP_KEY: randomBytes(32).toString("hex"),
        LOGIN_USER: "",
        LOGIN_HASH: "",
        LOGIN_SALT: "",
      };
      execFileSync(process.execPath, ["scripts/migrate.cjs"], { env, stdio: "inherit" });
      await fn(env);
    } finally {
      await control.query("DROP DATABASE " + name + " WITH (FORCE)");
    }
  } finally {
    await control.end();
  }
};
