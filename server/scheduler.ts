// Daily timer. Runs the pipeline at settings.schedule.time in settings.schedule.timezone
// (default 12:00 Australia/Sydney). If the computer was asleep/off at that time, the
// missed run is caught up when the server next starts (optional).
import { Cron } from "croner";
import { getDB } from "./store";
import { isRunning, localDate, runPipeline } from "./pipeline";

let job: Cron | null = null;

export function cronFor(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${m} ${h} * * *`;
}

export function schedule(): void {
  job?.stop();
  job = null;
  const { schedule: s } = getDB().settings;
  if (!s.enabled) return;
  job = new Cron(cronFor(s.time), { timezone: s.timezone, protect: true }, async () => {
    if (isRunning()) return;
    try {
      const run = await runPipeline("schedule");
      console.log(`[scheduler] daily run ${run.id}: ${run.counts.listOnDay} leads (${run.counts.hot} hot, ${run.counts.newLeads} new)`);
    } catch (e) {
      console.error("[scheduler] run failed", e);
    }
  });
  console.log(`[scheduler] daily run at ${s.time} ${s.timezone}; next: ${job.nextRun()?.toISOString()}`);
}

export function nextRunAt(): string | null {
  return job?.nextRun()?.toISOString() ?? null;
}

/** On startup: if today's scheduled time has passed and no run happened today, run now. */
export async function catchUp(now = new Date()): Promise<void> {
  const db = getDB();
  const s = db.settings.schedule;
  if (!s.enabled || !s.catchUpMissedRun) return;
  const today = localDate(now, s.timezone);
  const hhmm = new Intl.DateTimeFormat("en-GB", { timeZone: s.timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  if (hhmm < s.time) return;
  if (db.runs.some((r) => r.localDate === today && r.trigger !== "manual")) return;
  console.log("[scheduler] missed today's run — catching up now");
  await runPipeline("catch-up", now).catch((e) => console.error("[scheduler] catch-up failed", e));
}
