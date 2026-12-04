// `pnpm run-now` — run the daily pipeline once from the terminal (no server needed).
// Useful for testing, or for triggering from an external scheduler (cron, Task Scheduler).
import fs from "node:fs";
import { runPipeline } from "./pipeline";
import { getDB } from "./store";

if (fs.existsSync(".env")) process.loadEnvFile(".env");

const run = await runPipeline("manual");
const db = getDB();
console.log(`Run ${run.id} (${run.localDate}) — ${run.counts.listOnDay} on the list, ${run.counts.hot} hot, ${run.counts.newLeads} new`);
for (const r of run.sourceResults) console.log(`  ${r.ok ? "✓" : "✗"} ${r.source}: ${r.fetched}${r.error ? ` (${r.error})` : ""}`);
for (const id of run.leadIds.slice(0, 15)) {
  const l = db.leads[id];
  console.log(`  ${l.priority.toUpperCase().padEnd(5)} ${String(l.score).padStart(3)}  ${l.canonicalAddress} — ${l.signalType}${l.demo ? " (demo)" : ""}`);
}
if (run.errors.length) console.log("Errors:", run.errors);
