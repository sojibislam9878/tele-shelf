// Compares current row counts with the latest backup. Read-only. Usage: npm run db:verify
import { neon } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(process.cwd(), "..", "tele-shelf-backups");
const stamp = readFileSync(resolve(root, "LATEST"), "utf8").trim();
const before = JSON.parse(readFileSync(resolve(root, stamp, "_summary.json"), "utf8")).rows;
const sql = neon(process.env.DATABASE_URL);
let lost = false;
const report = {};
for (const [table, n] of Object.entries(before)) {
  const [{ count }] = await sql.query(`select count(*)::int as count from "${table}"`);
  const ok = count >= n;
  if (!ok) lost = true;
  report[table] = { before: n, now: count, status: ok ? "ok" : "ROWS MISSING" };
}
console.log(`Compared with backup ${stamp}`);
console.table(report);
if (lost) {
  console.error("Some rows are missing compared with the backup. Restore from the backup folder before continuing.");
  process.exit(1);
}
