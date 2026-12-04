import { useEffect, useMemo, useState } from "react";
import { Check, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Link } from "wouter";
import type { Lead, Priority, Settings, Status } from "@shared/types";
import AppShell, { Empty } from "@/components/AppShell";
import LeadRow from "@/components/LeadRow";
import SuburbPicker from "@/components/SuburbPicker";
import { api, auDateTime, useLoad } from "@/lib/api";

type Filter = "all" | Priority | "new" | "street" | "suburb";

function formatTime(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

function SourcePill({ on, label, hint }: { on: boolean; label: string; hint: string }) {
  return (
    <span title={hint} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] ${on ? "border-black text-black" : "border-border text-muted-foreground"}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${on ? "bg-black" : "bg-[#cfcfcf]"}`} />
      {label}
    </span>
  );
}

function sourcesOf(st: Status) {
  const s = st.settings.sources;
  const i = st.integrations;
  return [
    { label: "Google (Gumtree, Facebook, GarageSaleFinder…)", on: s.webSearch.enabled && i.serper, hint: i.serper ? "Live web search" : "Add SERPER_API_KEY to connect" },
    { label: "Gumtree", on: s.gumtree.enabled && i.apify, hint: i.apify ? "Apify Gumtree actor" : "Add APIFY_TOKEN to connect" },
    { label: "Facebook groups", on: s.facebookGroups.enabled && i.apify && s.facebookGroups.groupUrls.length > 0, hint: "Public local groups via Apify" },
    { label: "Marketplace", on: s.facebookMarketplace.enabled && i.apify, hint: "Facebook Marketplace via Apify" },
    ...(s.feeds.some((f) => f.enabled) ? [{ label: "RSS feeds", on: true, hint: "Your feeds" }] : []),
    ...(s.demo.enabled ? [{ label: "Demo data", on: true, hint: "Sample posts for testing" }] : []),
  ];
}

export default function Today() {
  const status = useLoad(api.status);
  const list = useLoad(() => api.list());
  const [area, setArea] = useState<Settings["area"] | null>(null);
  const [preview, setPreview] = useState<Status["areaSuburbs"]>([]);
  const [showAll, setShowAll] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (status.data && !area) setArea(structuredClone(status.data.settings.area));
  }, [status.data, area]);

  // Live preview of what the area covers
  useEffect(() => {
    if (!area) return;
    const t = setTimeout(async () => {
      const res = await fetch("/api/area-preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(area) });
      setPreview(await res.json());
    }, 150);
    return () => clearTimeout(t);
  }, [area]);

  const st = status.data;
  const run = list.data?.run ?? null;
  const leads = list.data?.leads ?? [];
  const newIds = new Set(list.data?.newToday ?? []);
  const counts = useMemo(
    () => ({
      hot: leads.filter((l) => l.priority === "hot").length,
      warm: leads.filter((l) => l.priority === "warm").length,
      street: leads.filter((l) => l.addressLevel !== "suburb").length,
      suburb: leads.filter((l) => l.addressLevel === "suburb").length,
      new: leads.filter((l) => newIds.has(l.id)).length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [leads, list.data?.newToday],
  );
  const shown = leads.filter((l) =>
    filter === "all" ? true : filter === "new" ? newIds.has(l.id) : filter === "street" ? l.addressLevel !== "suburb" : filter === "suburb" ? l.addressLevel === "suburb" : l.priority === filter,
  );

  const areaDirty = Boolean(st && area && JSON.stringify(area) !== JSON.stringify(st.settings.area));

  async function saveSettings(patch: (s: Settings) => void) {
    const next = structuredClone(st!.settings);
    patch(next);
    const updated = await api.saveSettings(next);
    status.setData(updated);
    return updated;
  }

  async function findLeads() {
    if (!area) return;
    setRunning(true);
    try {
      const saved = await saveSettings((s) => { s.area = area; });
      setArea(structuredClone(saved.settings.area));
      const r = await api.runNow();
      if (r.errors.length) toast.warning(r.errors[0]);
      toast.success(`${r.counts.listOnDay} leads in ${r.areaLabel} — ${r.counts.hot} hot`);
      await Promise.all([list.reload(), status.reload()]);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  function updateLead(l: Lead) {
    list.setData((d) => (d ? { ...d, leads: d.leads.map((x) => (x.id === l.id ? l : x)) } : d));
  }

  if (!st || !area) return <AppShell><div className="panel mt-16 h-72 animate-pulse" /></AppShell>;

  const sources = sourcesOf(st);
  const liveConnected = sources.some((s) => s.on && s.label !== "Demo data");
  const nearby = preview.filter((p) => !p.selected);
  const toggleSurrounding = () => setArea({ ...area, includeSurrounding: !area.includeSurrounding });

  return (
    <AppShell>
      {/* ── Search ─────────────────────────────── */}
      <section className="mx-auto max-w-3xl pt-14 pb-10 text-center md:pt-20">
        <p className="eyebrow mb-4">Seller signals · live</p>
        <h1 className="headline text-4xl md:text-6xl">Every seller in your area.</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground md:text-xl">
          Pick your suburbs. We search Gumtree, Facebook and the web for anyone selling, moving or about to.
        </p>

        <div className="mt-10 text-left">
          <SuburbPicker value={area.suburbs} onChange={(suburbs) => setArea({ ...area, suburbs })} />

          <div className="mt-4 flex flex-col gap-3 px-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2.5 text-sm">
              <button
                role="checkbox"
                aria-checked={area.includeSurrounding}
                aria-label="Include surrounding suburbs"
                onClick={toggleSurrounding}
                className={`flex h-5 w-5 items-center justify-center rounded-md border ${area.includeSurrounding ? "border-black bg-black text-white" : "border-[#bdbdbd] bg-white"}`}
              >
                {area.includeSurrounding && <Check size={14} strokeWidth={3} />}
              </button>
              <span className="cursor-pointer select-none" onClick={toggleSurrounding}>Include surrounding suburbs within</span>
              <select
                className="rounded-full border border-border bg-white px-2.5 py-1 text-sm disabled:opacity-40"
                value={area.radiusKm}
                disabled={!area.includeSurrounding}
                onChange={(e) => setArea({ ...area, radiusKm: Number(e.target.value) })}
                aria-label="Radius"
              >
                {[1, 2, 3, 5, 8, 10].map((k) => <option key={k} value={k}>{k} km</option>)}
              </select>
            </div>
            <button className="pill pill-dark !px-7 !py-3 !text-[15px]" onClick={findLeads} disabled={running || area.suburbs.length === 0}>
              {running ? <><Loader2 size={16} className="animate-spin" /> Searching…</> : "Find leads"}
            </button>
          </div>

          {area.suburbs.length > 0 && (
            <p className="mt-3 px-2 text-[13px] text-muted-foreground">
              Covering {preview.length} {preview.length === 1 ? "suburb" : "suburbs"}
              {nearby.length > 0 && (
                <>
                  {" "}· nearby: {(showAll ? nearby : nearby.slice(0, 8)).map((p) => `${p.name} (${p.distanceKm} km)`).join(", ")}
                  {nearby.length > 8 && (
                    <button className="ml-1 underline underline-offset-2" onClick={() => setShowAll((v) => !v)}>
                      {showAll ? "less" : `+${nearby.length - 8} more`}
                    </button>
                  )}
                </>
              )}
              {area.includeSurrounding && !st.suburbs.hasCoordinates && " · surrounding suburbs need the NSW suburb list (downloads automatically when the app is online)"}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2 border-t border-border pt-5">
            {sources.map((s) => <SourcePill key={s.label} {...s} />)}
            <Link href="/settings" className="ml-1 text-[12px] text-muted-foreground underline underline-offset-2 hover:text-black">
              {liveConnected ? "Manage sources" : "Connect live sources"}
            </Link>
          </div>
          {!liveConnected && (
            <p className="mt-3 text-center text-[13px] text-muted-foreground">
              No live sources connected yet, so results are {st.settings.sources.demo.enabled ? "demo data" : "from your imports only"}. Add a Serper key (free to start) to search Google live —{" "}
              <Link href="/settings" className="underline underline-offset-2">see Settings</Link>.
            </p>
          )}
        </div>
      </section>

      {/* ── Results ─────────────────────────────── */}
      {run ? (
        <>
          <div className="mb-4 flex flex-col gap-4 border-t border-border pt-10 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="eyebrow mb-2">Results · {run.areaLabel || "your area"}</p>
              <h2 className="headline text-3xl md:text-4xl">
                {counts.hot} hot <span className="text-muted-foreground">· {leads.length} total</span>
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Last pulled {auDateTime(run.finishedAt ?? run.startedAt)}
                {areaDirty ? " · area changed — press Find leads to update" : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-3.5 py-2 text-[13px]">
                <input
                  type="checkbox"
                  className="accent-black"
                  checked={st.settings.schedule.enabled}
                  onChange={async (e) => {
                    const on = e.target.checked;
                    await saveSettings((s) => { s.schedule.enabled = on; });
                    toast.success(on ? `Pulling this area daily at ${formatTime(st.settings.schedule.time)}` : "Daily pull paused");
                  }}
                />
                Pull daily at {formatTime(st.settings.schedule.time)}
              </label>
              <a className="pill pill-outline" href={`/api/list.csv?run=${run.id}`}>
                <Download size={15} /> CSV
              </a>
            </div>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-1">
            {([
              ["all", `All ${leads.length}`],
              ["hot", `Hot ${counts.hot}`],
              ["warm", `Warm ${counts.warm}`],
              ["watch", "Watch"],
              ["street", `With address ${counts.street}`],
              ["suburb", `Suburb only ${counts.suburb}`],
              ["new", `New today ${counts.new}`],
            ] as [Filter, string][]).map(([f, label]) => (
              <button key={f} className="chip" data-active={filter === f} onClick={() => setFilter(f)}>
                {label}
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <Empty title="Nothing here">No leads match this filter.</Empty>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border bg-white">
              {shown.map((l) => <LeadRow key={l.id} lead={l} isNew={newIds.has(l.id)} onChange={updateLead} />)}
            </div>
          )}

          {run.errors.length > 0 && (
            <div className="mt-6 rounded-2xl border border-border px-5 py-4 text-sm">
              <p className="font-medium">Some sources had problems on the last pull</p>
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                {run.errors.map((e) => <li key={e}>{e}</li>)}
              </ul>
            </div>
          )}
        </>
      ) : (
        <Empty title="Pick a suburb to start">
          Type one or more suburbs above, tick surrounding suburbs if you want the wider area, and press <b>Find leads</b>.
        </Empty>
      )}

      <p className="mx-auto mt-12 max-w-3xl text-center text-xs leading-relaxed text-muted-foreground">
        A sale, move or agent question is a prompt to review, not proof someone will sell. Posts older than {st.settings.freshnessDays} days drop off.
        Check privacy and direct-marketing rules before contacting anyone.
      </p>
    </AppShell>
  );
}
