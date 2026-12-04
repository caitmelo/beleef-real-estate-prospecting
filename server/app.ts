import express, { type Express, type Request, type Response } from "express";
import {
  filterLeads,
  toCsv,
  type ProspectRun,
  type PublicConfig,
  type RunTrigger,
} from "../shared/prospecting";
import {
  createMemorySearch,
  normaliseSearch,
  type SearchStore,
} from "./prospecting/savedSearch";
import { searchPublicLeads } from "./prospecting/liveSearch";
import type { RunStore } from "./prospecting/store";

export interface AppDeps {
  store: RunStore;
  run: (trigger: RunTrigger) => Promise<ProspectRun>;
  config: PublicConfig;
  search?: SearchStore;
}

function sendError(res: Response, error: unknown) {
  const status = (error as { statusCode?: number }).statusCode ?? 500;
  const message =
    error instanceof Error ? error.message : "The request failed.";
  res.status(status).json({ error: message });
}

function queryFilters(req: Request) {
  const minRaw =
    typeof req.query.minScore === "string" ? Number(req.query.minScore) : 0;
  return {
    suburb: typeof req.query.suburb === "string" ? req.query.suburb : "all",
    minScore: Number.isFinite(minRaw) ? minRaw : 0,
    signal: typeof req.query.signal === "string" ? req.query.signal : "all",
  };
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  const search = deps.search ?? createMemorySearch();
  app.disable("x-powered-by");
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/leads", async (req, res, next) => {
    try {
      const raw = typeof req.query.suburbs === "string" ? req.query.suburbs : "";
      const suburbs = raw
        .split(",")
        .map(item => item.trim())
        .filter(Boolean)
        .slice(0, 6);
      if (suburbs.length === 0) {
        res.status(400).json({ error: "Type a suburb." });
        return;
      }
      const surrounding = req.query.surrounding === "1" || req.query.surrounding === "true";
      const result = await searchPublicLeads(suburbs, surrounding);
      await search.save({ suburbs: result.query.length ? result.query : suburbs, includeSurrounding: surrounding });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/search", async (_req, res, next) => {
    try {
      res.json(await search.get());
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/search", async (req, res, next) => {
    try {
      const saved = normaliseSearch(req.body);
      await search.save(saved);
      res.json(saved);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/config", (_req, res) => {
    res.json(deps.config);
  });

  app.get("/api/runs", async (_req, res, next) => {
    try {
      const runs = await deps.store.list();
      res.json(
        runs.map(run => ({
          id: run.id,
          startedAt: run.startedAt,
          trigger: run.trigger,
          dataMode: run.dataMode,
          leadCount: run.leads.length,
          heldCount: run.held.length,
        }))
      );
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/runs/latest", async (_req, res, next) => {
    try {
      const run = await deps.store.latest();
      if (!run) {
        res.status(404).json({ error: "No collection has run yet." });
        return;
      }
      res.json(run);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/runs/latest/export.csv", async (req, res, next) => {
    try {
      const run = await deps.store.latest();
      if (!run) {
        res.status(404).type("text/plain").send("No collection has run yet.");
        return;
      }
      sendCsv(res, run, queryFilters(req));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/runs", async (_req, res, next) => {
    try {
      const run = await deps.run("manual");
      res.status(201).json(run);
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get("/api/runs/:id/export.csv", async (req, res, next) => {
    try {
      const runs = await deps.store.list();
      const run = runs.find(item => item.id === req.params.id);
      if (!run) {
        res.status(404).type("text/plain").send("Run not found.");
        return;
      }
      sendCsv(res, run, queryFilters(req));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/runs/:id", async (req, res, next) => {
    try {
      const runs = await deps.store.list();
      const run = runs.find(item => item.id === req.params.id);
      if (!run) {
        res.status(404).json({ error: "Run not found." });
        return;
      }
      res.json(run);
    } catch (error) {
      next(error);
    }
  });

  app.use((error: unknown, _req: Request, res: Response, _next: () => void) => {
    sendError(res, error);
  });

  return app;
}

function sendCsv(
  res: Response,
  run: ProspectRun,
  filters: { suburb?: string; minScore?: number; signal?: string }
) {
  const leads = filterLeads(run.leads, filters);
  const csv = toCsv(leads, run.timezone);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="beleef_hot_leads_${run.id}.csv"`
  );
  res.send(csv);
}
