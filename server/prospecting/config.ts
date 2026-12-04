import {
  buildPublicConfig,
  dailyCron,
  type DataMode,
  type PublicConfig,
} from "../../shared/prospecting";

export interface AppConfig {
  dataMode: DataMode;
  scheduleTime: string;
  cron: string;
  timezone: string;
  port: number;
  runOnStart: boolean;
  planningEnabled: boolean;
  planningBaseUrl: string;
  domainClientId: string;
  domainClientSecret: string;
  proptrackApiKey: string;
  proptrackApiBase: string;
  proptrackListingsPath: string;
  suburbs: string[];
  storePath: string;
  publicConfig: PublicConfig;
}

const PLANNING_URL = "https://api.apps1.nsw.gov.au/eplanning/data/v0/OnlineDA";

function readMode(value: string | undefined): DataMode {
  if (!value || value.trim() === "" || value.trim() === "demo") return "demo";
  if (value.trim() === "live") return "live";
  throw new Error("DATA_MODE must be demo or live.");
}

function readTime(value: string | undefined): string {
  const time = (value ?? "12:00").trim();
  dailyCron(time);
  return time;
}

function readZone(value: string | undefined): string {
  const zone = (value ?? "Australia/Sydney").trim();
  new Intl.DateTimeFormat("en-AU", { timeZone: zone });
  return zone;
}

function readFlag(value: string | undefined, fallback: boolean): boolean {
  if (value == null || value.trim() === "") return fallback;
  return !["0", "false", "no", "off"].includes(value.trim().toLowerCase());
}

export function parseSuburbs(value: string | undefined): string[] {
  const items = (value ?? "Hurstville,Marrickville,Bondi")
    .split(",")
    .map(item => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : ["Hurstville"];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const dataMode = readMode(env.DATA_MODE);
  const scheduleTime = readTime(env.PROSPECT_SCHEDULE_TIME);
  const timezone = readZone(env.PROSPECT_TIMEZONE);
  const cron = (env.PROSPECT_CRON ?? "").trim() || dailyCron(scheduleTime);
  const domainClientId = (env.DOMAIN_CLIENT_ID ?? "").trim();
  const domainClientSecret = (env.DOMAIN_CLIENT_SECRET ?? "").trim();
  const proptrackApiKey = (env.PROPTRACK_API_KEY ?? "").trim();
  const proptrackApiBase = (env.PROPTRACK_API_BASE ?? "")
    .trim()
    .replace(/\/$/, "");
  const proptrackListingsPath = (env.PROPTRACK_LISTINGS_PATH ?? "").trim();
  const planningEnabled = readFlag(env.ENABLE_PLANNING_PORTAL, true);
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error("PORT must be a positive whole number.");
  }

  const publicConfig = buildPublicConfig({
    dataMode,
    scheduleTime,
    timezone,
    cron,
    planningEnabled,
    domainConfigured: Boolean(domainClientId && domainClientSecret),
    proptrackReady: Boolean(
      proptrackApiKey && proptrackApiBase && proptrackListingsPath
    ),
  });

  return {
    dataMode,
    scheduleTime,
    cron,
    timezone,
    port,
    runOnStart: readFlag(env.RUN_ON_START, true),
    planningEnabled,
    planningBaseUrl: (env.PLANNING_PORTAL_BASE_URL ?? PLANNING_URL).trim(),
    domainClientId,
    domainClientSecret,
    proptrackApiKey,
    proptrackApiBase,
    proptrackListingsPath,
    suburbs: parseSuburbs(env.PROSPECT_SUBURBS),
    storePath: (env.PROSPECT_STORE_PATH ?? "data/prospect-runs.json").trim(),
    publicConfig,
  };
}
