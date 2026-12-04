import cron from "node-cron";

export function startDailySchedule(
  expression: string,
  timezone: string,
  task: () => void
): { stop: () => void } {
  if (!cron.validate(expression)) {
    throw new Error(`Cron expression is not valid: ${expression}`);
  }
  const job = cron.schedule(expression, task, { timezone });
  return {
    stop() {
      job.stop();
    },
  };
}
