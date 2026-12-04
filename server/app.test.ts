import { afterEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { buildDemoRun } from "../shared/demoRecords";
import { createApp } from "./app";
import { loadConfig } from "./prospecting/config";
import { createMemoryStore } from "./prospecting/store";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createFileStore } from "./prospecting/store";

const NOW = new Date("2026-12-04T01:00:00.000Z");

describe("http api", () => {
  const servers: { close: () => Promise<void> }[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map(server => server.close()));
  });

  async function listen(app: ReturnType<typeof createApp>) {
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve =>
      server.once("listening", () => resolve())
    );
    const port = (server.address() as AddressInfo).port;
    servers.push({
      close: () =>
        new Promise((resolve, reject) => {
          server.close(error => (error ? reject(error) : resolve()));
        }),
    });
    return `http://127.0.0.1:${port}`;
  }

  it("returns the stored run and a csv export", async () => {
    const stored = buildDemoRun(NOW, "startup", "run_http");
    const store = createMemoryStore([stored]);
    let calls = 0;
    const app = createApp({
      store,
      config: loadConfig({ DATA_MODE: "demo" }).publicConfig,
      run: async () => {
        calls += 1;
        const next = buildDemoRun(
          NOW,
          "manual",
          `run_manual_${calls}`,
          stored.leads
        );
        await store.save(next);
        return next;
      },
    });
    const base = await listen(app);
    const health = await fetch(`${base}/api/health`);
    expect(health.status).toBe(200);
    const latest = await fetch(`${base}/api/runs/latest`);
    expect(latest.status).toBe(200);
    const body = (await latest.json()) as { id: string; leads: unknown[] };
    expect(body.id).toBe("run_http");
    expect(body.leads.length).toBe(stored.leads.length);

    const csv = await fetch(
      `${base}/api/runs/latest/export.csv?suburb=Bondi&minScore=0&signal=all`
    );
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-type")).toContain("text/csv");
    const text = await csv.text();
    expect(text).toContain("Bondi");
    expect(text).toContain("04/12/2026");
    expect(text).not.toContain("Marrickville");

    const created = await fetch(`${base}/api/runs`, { method: "POST" });
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { trigger: string };
    expect(createdBody.trigger).toBe("manual");
  });
});

describe("file store", () => {
  it("writes and reads a run", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "beleef-runs-"));
    const store = createFileStore(path.join(dir, "runs.json"));
    const run = buildDemoRun(NOW, "manual", "run_file");
    await store.save(run);
    expect((await store.latest())?.id).toBe("run_file");
    expect(await store.list()).toHaveLength(1);
  });
});
