import path from "node:path";
import { createServer } from "node:http";
import express from "express";
import { fileURLToPath } from "node:url";
import { createApp } from "./app";
import { loadConfig } from "./prospecting/config";
import { createRunner } from "./prospecting/runner";
import { startDailySchedule } from "./prospecting/scheduler";
import { sourcesFor } from "./prospecting/sources";
import { createFileSearch } from "./prospecting/savedSearch";
import { searchPublicLeads } from "./prospecting/liveSearch";
import { createFileStore } from "./prospecting/store";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  const config = loadConfig();
  const store = createFileStore(path.resolve(config.storePath));
  const search = createFileSearch(
    path.resolve(path.dirname(config.storePath), "saved-search.json")
  );
  const run = createRunner({
    store,
    sources: sourcesFor(config),
    config,
  });
  const app = createApp({
    store,
    run,
    config: config.publicConfig,
    search,
  });

  if (process.env.NODE_ENV === "production") {
    const staticPath = path.resolve(__dirname, "public");
    app.use(express.static(staticPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(staticPath, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configFile: path.resolve(__dirname, "..", "vite.config.ts"),
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, "0.0.0.0", () => resolve());
  });

  console.log(`BELeEF hot leads on http://127.0.0.1:${config.port}/`);
  console.log(
    `Schedule ${config.cron} (${config.timezone}). Data mode ${config.dataMode}.`
  );

  let scheduled = false;
  startDailySchedule(config.cron, config.timezone, () => {
    if (scheduled) return;
    scheduled = true;
    void (async () => {
      const saved = await search.get();
      if (saved.suburbs.length === 0) return;
      const result = await searchPublicLeads(saved.suburbs, saved.includeSurrounding);
      console.log(
        `Noon refresh suburbs=${saved.suburbs.join(",")} cards=${result.cards.length}`
      );
    })()
      .catch(error => {
        console.error(
          "Scheduled collection failed.",
          error instanceof Error ? error.message : error
        );
      })
      .finally(() => {
        scheduled = false;
      });
  });
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
