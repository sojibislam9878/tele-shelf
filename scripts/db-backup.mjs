// Backs up every table to JSON, outside the repo: ../tele-shelf-backups/<timestamp>/
// Read-only. Usage: npm run db:backup   (db:deploy runs this before every migration)
import { neon } from "@neondatabase/serverless";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
const sql = neon(process.env.DATABASE_URL);
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const outDir = resolve(process.cwd(), "..", "tele-shelf-backups", stamp);
mkdirSync(outDir, { recursive: true });

const tables = await sql.query(
  `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`,
);
const rows = {};
for (const { table_name } of tables) {
  const data = await sql.query(`select * from "${table_name}"`);
  writeFileSync(join(outDir, `${table_name}.json`), JSON.stringify(data, null, 2));
  rows[table_name] = data.length;
}
writeFileSync(join(outDir, "_summary.json"), JSON.stringify({ takenAt: new Date().toISOString(), rows }, null, 2));
writeFileSync(resolve(outDir, "..", "LATEST"), stamp);
console.log(`Backup saved to ${outDir}`);
console.table(rows);
