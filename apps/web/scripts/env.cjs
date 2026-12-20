const fs = require("node:fs");
for (const file of [".env.local", ".env"]) if (fs.existsSync(file)) process.loadEnvFile(file);
if (!process.env.DATABASE_URL) throw new Error("缺少 DATABASE_URL，请先运行 npm run db:setup");
