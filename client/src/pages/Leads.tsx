import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { buildDemoRun } from "@shared/demoRecords";
import {
  filterLeads,
  formatLongDate,
  formatSydneyDate,
  formatSydneyTime,
  HEAT_BAND_LABEL,
  LISTING_LABEL,
  SIGNAL_LABEL,
  toCsv,
  TRIGGER_LABEL,
  type ProspectRun,
  type PublicConfig,
  type SignalType,
} from "@shared/prospecting";
import { copy } from "./leadsCopy";

interface RunSummary {
  id: string;
  startedAt: string;
  trigger: ProspectRun["trigger"];
  dataMode: ProspectRun["dataMode"];
  leadCount: number;
  heldCount: number;
}

const SIGNALS = Object.keys(SIGNAL_LABEL) as SignalType[];

function sampleConfig(): PublicConfig {
  return {
    dataMode: "demo",
    scheduleTime: "12:00",
    scheduleLabel: "12:00 pm",
    cron: "0 12 * * *",
    timezone: "Australia/Sydney",
    sources: [
      {
        id: "sample",
        name: "Sample set",
        kind: "sample",
        configured: true,
        active: true,
        needs: "On when data mode is sample. No key. Records are fictional.",
      },
      {
        id: "planning_portal",
        name: "NSW Planning Portal",
        kind: "live",
        configured: true,
        active: false,
        needs: "Public open data. No key. Used when data mode is live.",
      },
      {
        id: "domain",
        name: "Domain",
        kind: "live",
        configured: false,
        active: false,
        needs:
          "Add a Domain client id and client secret. Used when data mode is live.",
      },
      {
        id: "proptrack",
        name: "PropTrack",
        kind: "live",
        configured: false,
        active: false,
        needs:
          "Add a PropTrack key, base URL, and listings path from your contract.",
      },
    ],
  };
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(copy.loadError);
  return response.json() as Promise<T>;
}

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function Leads() {
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [run, setRun] = useState<ProspectRun | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [suburb, setSuburb] = useState("all");
  const [minScore, setMinScore] = useState(0);
  const [signal, setSignal] = useState("all");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const health = await fetch("/api/health");
        const healthType = health.headers.get("content-type") ?? "";
        if (!health.ok || !healthType.includes("json")) throw new Error("offline");
        const [nextConfig, listResponse, latestResponse] = await Promise.all([
          readJson<PublicConfig>(await fetch("/api/config")),
          readJson<RunSummary[]>(await fetch("/api/runs")),
          fetch("/api/runs/latest"),
        ]);
        if (cancelled) return;
        setConfig(nextConfig);
        setRuns(listResponse);
        setOffline(false);
        if (latestResponse.status === 404) setRun(null);
        else setRun(await readJson<ProspectRun>(latestResponse));
      } catch {
        if (cancelled) return;
        const preview = buildDemoRun(new Date(), "startup", "preview");
        setOffline(true);
        setConfig(sampleConfig());
        setRun(preview);
        setRuns([
          {
            id: preview.id,
            startedAt: preview.startedAt,
            trigger: preview.trigger,
            dataMode: preview.dataMode,
            leadCount: preview.leads.length,
            heldCount: preview.held.length,
          },
        ]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(
    () => (run ? filterLeads(run.leads, { suburb, minScore, signal }) : []),
    [run, suburb, minScore, signal]
  );

  const suburbs = useMemo(() => {
    const names = new Set(
      (run?.leads ?? []).map(lead => lead.suburb).filter(Boolean)
    );
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [run]);

  async function selectRun(id: string) {
    if (offline) return;
    setError("");
    try {
      const next = await readJson<ProspectRun>(await fetch(`/api/runs/${id}`));
      setRun(next);
      setSuburb("all");
      setSignal("all");
      setMinScore(0);
    } catch {
      setError(copy.loadError);
    }
  }

  async function runNow() {
    setRunning(true);
    setError("");
    try {
      if (offline) {
        const next = buildDemoRun(
          new Date(),
          "manual",
          `preview_${Date.now()}`,
          run?.leads ?? []
        );
        setRun(next);
        return;
      }
      const response = await fetch("/api/runs", { method: "POST" });
      if (!response.ok) throw new Error(copy.loadError);
      const next = (await response.json()) as ProspectRun;
      setRun(next);
      const list = await readJson<RunSummary[]>(await fetch("/api/runs"));
      setRuns(list);
    } catch {
      setError(copy.loadError);
    } finally {
      setRunning(false);
    }
  }

  function exportCsv() {
    if (!run) return;
    if (offline) {
      downloadCsv("beleef_hot_leads.csv", toCsv(filtered, run.timezone));
      return;
    }
    const params = new URLSearchParams({
      suburb,
      minScore: String(minScore),
      signal,
    });
    const link = document.createElement("a");
    link.href = `/api/runs/${run.id}/export.csv?${params.toString()}`;
    link.download = "beleef_hot_leads.csv";
    link.click();
  }

  const schedule =
    config?.scheduleLabel === "Custom schedule"
      ? copy.customSchedule
      : `${copy.scheduleDaily} ${config?.scheduleLabel ?? "12:00 pm"} ${copy.sydneyTime}`;

  const totalLeads = run?.leads.length ?? 0;
  const leadNoun = totalLeads === 1 ? copy.leadOne : copy.leadWord;
  const counts = {
    hot: (run?.leads ?? []).filter(lead => lead.heatBand === "hot").length,
    warm: (run?.leads ?? []).filter(lead => lead.heatBand === "warm").length,
    review: (run?.leads ?? []).filter(lead => lead.heatBand === "review")
      .length,
  };

  return (
    <div className="leads-ui min-h-screen bg-white text-foreground">
      <div className="border-b border-border bg-muted px-4 py-3 text-center text-xs leading-relaxed">
        {offline
          ? copy.offlineBanner
          : run?.dataMode === "live"
            ? copy.liveBanner
            : copy.sampleBanner}
      </div>
      <header className="border-b border-border">
        <div className="container flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              className="text-xs font-semibold uppercase tracking-[0.22em]"
            >
              {copy.brand}
            </Link>
            <span className="text-border" aria-hidden="true">
              |
            </span>
            <span className="truncate text-[11px] uppercase tracking-[0.16em] text-neutral-500">
              {copy.product}
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden text-[11px] uppercase tracking-[0.14em] text-neutral-500 md:inline">
              {schedule}
            </span>
            <Link
              href="/neighbourhood"
              className="hidden border border-border px-2.5 py-1.5 text-[11px] uppercase tracking-[0.12em] text-neutral-600 sm:inline"
            >
              {copy.neighbourhood}
            </Link>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!run}
              className="border border-foreground px-2.5 py-1.5 text-[11px] uppercase tracking-[0.12em] disabled:opacity-40"
            >
              {copy.exportCsv}
            </button>
            <button
              type="button"
              onClick={() => void runNow()}
              disabled={running}
              className="bg-foreground px-2.5 py-1.5 text-[11px] uppercase tracking-[0.12em] text-background disabled:opacity-60"
            >
              {running ? copy.running : copy.runNow}
            </button>
          </div>
        </div>
      </header>

      <section className="bg-foreground text-background">
        <div className="container py-8 sm:py-12">
          <p className="text-[11px] uppercase tracking-[0.2em] text-white/60">
            {copy.todayKicker}
          </p>
          <h1 className="mt-3 max-w-4xl text-3xl font-semibold tracking-tight sm:text-5xl">
            {run ? formatLongDate(run.startedAt, run.timezone) : copy.loading}
          </h1>
          <p className="mt-4 text-sm text-white/70 sm:text-base">
            {run
              ? `${totalLeads} ${leadNoun}  ·  ${counts.hot} ${copy.countsHot}  ·  ${counts.warm} ${copy.countsWarm}  ·  ${counts.review} ${copy.countsReview}${
                  filtered.length === totalLeads
                    ? ""
                    : `  ·  ${filtered.length} ${copy.shown}`
                }`
              : schedule}
          </p>
          <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-white/50 md:hidden">
            {schedule}
          </p>
        </div>
      </section>

      <div className="border-b border-border">
        <p className="container py-3 text-xs leading-relaxed text-neutral-600">
          {copy.dnc} {copy.spam}
        </p>
      </div>

      <div className="container py-8">
        {loading ? (
          <p className="text-sm text-neutral-500">{copy.loading}</p>
        ) : null}
        {error ? <p className="mb-4 text-sm">{error}</p> : null}
        {!loading && !run ? (
          <div className="border border-border px-4 py-8">
            <h2 className="text-xl font-semibold">{copy.emptyTitle}</h2>
            <p className="mt-2 text-sm text-neutral-600">{copy.emptyBody}</p>
          </div>
        ) : null}

        {run ? (
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-[260px_minmax(0,1fr)]">
            <aside className="order-2 lg:order-1">
              <div className="space-y-8 lg:sticky lg:top-6">
                <div>
                  <p className="mb-3 text-[11px] uppercase tracking-[0.16em] text-neutral-500">
                    {copy.run}
                  </p>
                  <label className="block text-sm">
                    <span className="sr-only">{copy.run}</span>
                    <select
                      value={run.id}
                      onChange={event => void selectRun(event.target.value)}
                      className="w-full border border-border bg-white px-2 py-2 text-sm"
                    >
                      {(runs.length
                        ? runs
                        : [
                            {
                              id: run.id,
                              startedAt: run.startedAt,
                              trigger: run.trigger,
                              dataMode: run.dataMode,
                              leadCount: run.leads.length,
                              heldCount: run.held.length,
                            },
                          ]
                      ).map(item => (
                        <option key={item.id} value={item.id}>
                          {formatSydneyDate(item.startedAt, run.timezone)}{" "}
                          {formatSydneyTime(item.startedAt, run.timezone)}{" "}
                          {TRIGGER_LABEL[item.trigger]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between gap-3 border-b border-border py-2">
                      <dt className="text-neutral-500">{copy.startedBy}</dt>
                      <dd>{TRIGGER_LABEL[run.trigger]}</dd>
                    </div>
                    <div className="flex justify-between gap-3 border-b border-border py-2">
                      <dt className="text-neutral-500">{copy.mode}</dt>
                      <dd>
                        {run.dataMode === "demo"
                          ? copy.modeSample
                          : copy.modeLive}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div>
                  <p className="mb-3 text-[11px] uppercase tracking-[0.16em] text-neutral-500">
                    {copy.sources}
                  </p>
                  <ul className="space-y-3">
                    {(config?.sources ?? []).map(source => {
                      const health = run.sources.find(
                        item => item.id === source.id
                      );
                      return (
                        <li key={source.id} className="text-sm">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="font-medium">{source.name}</span>
                            <span className="text-[11px] uppercase tracking-[0.12em] text-neutral-500">
                              {source.active ? copy.active : copy.idle}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-neutral-600">
                            {health?.detail || source.needs}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div>
                  <p className="mb-3 text-[11px] uppercase tracking-[0.16em] text-neutral-500">
                    {copy.complianceTitle}
                  </p>
                  <div className="space-y-3 text-xs leading-relaxed text-neutral-600">
                    <p>{copy.review}</p>
                    <p>{copy.privacy}</p>
                    <p>{copy.listingDisclaimer}</p>
                    {run.sources.some(
                      source =>
                        source.id === "planning_portal" &&
                        source.status === "ok"
                    ) ? (
                      <p>{copy.planningCredit}</p>
                    ) : null}
                  </div>
                </div>

                <details className="text-sm">
                  <summary className="cursor-pointer text-[11px] uppercase tracking-[0.16em] text-neutral-500">
                    {copy.heldBack} ({run.held.length})
                  </summary>
                  {run.held.length === 0 ? (
                    <p className="mt-3 text-xs text-neutral-600">
                      {copy.nothingHeld}
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-3">
                      {run.held.map((item, index) => (
                        <li
                          key={`${item.reason}-${index}`}
                          className="border-b border-border pb-3"
                        >
                          <p className="font-medium">{item.reasonLabel}</p>
                          <p className="text-xs text-neutral-600">
                            {item.rawAddress}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-neutral-600">
                            {item.detail}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
              </div>
            </aside>

            <main className="order-1 min-w-0 lg:order-2">
              <div className="mb-6 flex flex-wrap items-end gap-2">
                <span className="mr-1 pb-2 text-[11px] uppercase tracking-[0.16em] text-neutral-500">
                  {copy.filter}
                </span>
                <label className="text-xs text-neutral-500">
                  {copy.suburb}
                  <select
                    value={suburb}
                    onChange={event => setSuburb(event.target.value)}
                    className="mt-1 block border border-border bg-white px-2 py-1.5 text-sm text-foreground"
                  >
                    <option value="all">{copy.allSuburbs}</option>
                    {suburbs.map(name => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs text-neutral-500">
                  {copy.minimumScore}
                  <select
                    value={minScore}
                    onChange={event => setMinScore(Number(event.target.value))}
                    className="mt-1 block border border-border bg-white px-2 py-1.5 text-sm text-foreground"
                  >
                    <option value={0}>{copy.anyScore}</option>
                    <option value={40}>{copy.score40}</option>
                    <option value={70}>{copy.score70}</option>
                  </select>
                </label>
                <label className="text-xs text-neutral-500">
                  {copy.signal}
                  <select
                    value={signal}
                    onChange={event => setSignal(event.target.value)}
                    className="mt-1 block border border-border bg-white px-2 py-1.5 text-sm text-foreground"
                  >
                    <option value="all">{copy.allSignals}</option>
                    {SIGNALS.map(type => (
                      <option key={type} value={type}>
                        {SIGNAL_LABEL[type]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {filtered.length === 0 ? (
                <p className="border border-border px-4 py-8 text-sm text-neutral-600">
                  {copy.noMatches}
                </p>
              ) : (
                <div className="border border-border">
                  {filtered.map(lead => (
                    <article
                      key={lead.id}
                      className="border-b border-border px-4 py-4 last:border-b-0"
                    >
                      <div className="grid grid-cols-[56px_minmax(0,1fr)] gap-4">
                        <div
                          className={`flex h-14 w-14 items-center justify-center text-lg font-semibold ${
                            lead.heatBand === "hot"
                              ? "bg-foreground text-background"
                              : lead.heatBand === "warm"
                                ? "bg-neutral-700 text-white"
                                : "border border-foreground text-foreground"
                          }`}
                          aria-label={`${copy.heat} ${lead.heatScore}`}
                        >
                          {lead.heatScore}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h2 className="text-base font-semibold leading-snug sm:text-lg">
                              {lead.canonicalAddress}
                            </h2>
                            <span className="text-[11px] uppercase tracking-[0.14em] text-neutral-500">
                              {HEAT_BAND_LABEL[lead.heatBand]} · {lead.status}
                            </span>
                          </div>
                          <p className="mt-3 text-[11px] uppercase tracking-[0.14em] text-neutral-500">
                            {copy.why}
                          </p>
                          <ul className="mt-1 space-y-1">
                            {lead.signals.map(item => (
                              <li
                                key={item.sourceRecordId}
                                className="text-sm leading-relaxed"
                              >
                                <span className="text-neutral-500">
                                  {item.label}.{" "}
                                </span>
                                {item.summary}
                              </li>
                            ))}
                          </ul>
                          <p className="mt-3 text-sm">
                            <span className="text-neutral-500">
                              {copy.contact}.{" "}
                            </span>
                            {lead.contactName
                              ? `${lead.contactLabel}: ${lead.contactName}`
                              : lead.contactLabel}
                          </p>
                          <p className="text-xs leading-relaxed text-neutral-600">
                            {lead.contactNote}
                          </p>
                          <p className="mt-2 text-sm">
                            <span className="text-neutral-500">
                              {copy.listingCheck}.{" "}
                            </span>
                            {LISTING_LABEL[lead.listingStatus]}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-3">
                              {lead.sourceLinks.map(link =>
                                link.url.startsWith("/") ? (
                                  <Link
                                    key={link.url}
                                    href={link.url}
                                    className="text-[11px] uppercase tracking-[0.12em] underline decoration-neutral-300 underline-offset-4"
                                  >
                                    {link.name}
                                  </Link>
                                ) : (
                                  <a
                                    key={link.url}
                                    href={link.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[11px] uppercase tracking-[0.12em] underline decoration-neutral-300 underline-offset-4"
                                  >
                                    {link.name}
                                  </a>
                                )
                              )}
                            </div>
                            <p className="text-[11px] uppercase tracking-[0.12em] text-neutral-500">
                              {copy.found}{" "}
                              {formatSydneyDate(lead.firstSeenAt, run.timezone)}
                            </p>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </main>
          </div>
        ) : null}
      </div>

      <footer className="border-t border-border">
        <div className="container flex flex-col gap-2 py-6 text-[11px] uppercase tracking-[0.14em] text-neutral-500 sm:flex-row sm:justify-between">
          <span>
            {copy.footer} | {copy.place}
          </span>
          <Link href="/neighbourhood" className="sm:hidden">
            {copy.neighbourhood}
          </Link>
        </div>
      </footer>
    </div>
  );
}
