// Applies every SQL file in supabase/migrations in order.
//   node scripts/migrate.mjs          (reads DATABASE_URL from .env.local)
// Migrations are written to be idempotent, so re-running is safe.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import pg from "pg";

config({ path: ".env.local" });
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set (.env.local)");
  process.exit(1);
}

const dir = path.join(process.cwd(), "supabase", "migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  for (const f of files) {
    process.stdout.write(`→ ${f} … `);
    await client.query(readFileSync(path.join(dir, f), "utf8"));
    console.log("ok");
  }
  // ask PostgREST to pick up schema changes immediately
  await client.query("notify pgrst, 'reload schema'");
} finally {
  await client.end();
}
