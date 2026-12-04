import { nanoid } from "nanoid";
import {
  buildRun,
  type ProspectRun,
  type RunTrigger,
} from "../../shared/prospecting";
import type { AppConfig } from "./config";
import type { SourceAdapter } from "./sources";
import type { RunStore } from "./store";

export interface RunnerDeps {
  store: RunStore;
  sources: SourceAdapter[];
  config: AppConfig;
  now?: () => Date;
  fetchImpl?: typeof fetch;
  createId?: () => string;
  suburbsForRun?: () => Promise<string[]>;
}

export function createRunner(
  deps: RunnerDeps
): (trigger: RunTrigger) => Promise<ProspectRun> {
  let inFlight = false;
  return async function run(trigger: RunTrigger): Promise<ProspectRun> {
    if (inFlight) {
      const error = new Error("A collection is already running.");
      (error as Error & { statusCode?: number }).statusCode = 409;
      throw error;
    }
    inFlight = true;
    try {
      const now = (deps.now ?? (() => new Date()))();
      const suburbs = (await deps.suburbsForRun?.()) ?? deps.config.suburbs;
      const config = { ...deps.config, suburbs };
      const records = [];
      const contextSales = [];
      const sourceHealth = [];
      for (const source of deps.sources) {
        try {
          const result = await source.collect({
            now,
            config,
            fetchImpl: deps.fetchImpl ?? fetch,
          });
          records.push(...result.records);
          contextSales.push(...(result.contextSales ?? []));
          sourceHealth.push(result.health);
        } catch (error) {
          sourceHealth.push({
            id: source.id,
            name: source.name,
            role: source.role,
            status: "error" as const,
            detail:
              error instanceof Error ? error.message : "The source failed.",
          });
        }
      }
      const previousLeads = (await deps.store.list()).flatMap(
        item => item.leads
      );
      const prospect = buildRun({
        id: (deps.createId ?? (() => `run_${nanoid(10)}`))(),
        now,
        trigger,
        dataMode: deps.config.dataMode,
        scheduleTime: deps.config.scheduleTime,
        timezone: deps.config.timezone,
        records,
        previousLeads,
        sourceHealth,
        contextSales,
      });
      await deps.store.save(prospect);
      console.log(
        `Prospect run ${prospect.id} ${prospect.trigger} leads=${prospect.leads.length} held=${prospect.held.length}`
      );
      return prospect;
    } finally {
      inFlight = false;
    }
  };
}
