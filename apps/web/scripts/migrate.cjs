require("./env.cjs");
const { Pool } = require("pg");
const { drizzle } = require("drizzle-orm/node-postgres");
const { migrate } = require("drizzle-orm/node-postgres/migrator");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
migrate(drizzle(pool), { migrationsFolder: "drizzle" })
  .then(() => console.log("PostgreSQL migration OK"))
  .catch((err) => {
    console.error(err.cause?.message ?? err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
