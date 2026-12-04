import { useMemo, useState } from "react";
import { Download, Play } from "lucide-react";
import { toast } from "sonner";
import { Link } from "wouter";
import type { Lead, Priority } from "@shared/types";
import AppShell, { Empty, PageHead } from "@/components/AppShell";
import LeadRow from "@/components/LeadRow";
import { api, auDate, auDateTime, useLoad } from "@/lib/api";

type Filter = "all" | Priority | "new";

function formatTime(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

export default function Today() {
  const status = useLoad(api.status);
  const list = useLoad(() => api.list());
  const [filter, setFilter] = useState<Filter>("all");
  const [running, setRunning] = useState(false);

  const run = list.data?.run ?? null;
  const leads = list.data?.leads ?? [];
  const newIds = new Set(list.data?.newToday ?? []);
  const counts = useMemo(
    () => ({
      hot: leads.filter((l) => l.priority === "hot").length,
      warm: leads.filter((l) => l.priority === "warm").length,
      watch: leads.filter((l) => l.priority === "watch").length,
      new: leads.filter((l) => newIds.has(l.id)).length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [leads, run?.id],
  );
  const shown = leads.filter((l) => (filter === "all" ? true : filter === "new" ? newIds.has(l.id) : l.priority === filter));

  async function runNow() {
    setRunning(true);
    try {
      const r = await api.runNow();
      toast.success(`Pulled ${r.counts.listOnDay} leads — ${r.counts.hot} hot, ${r.counts.newLeads} new`);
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

  const s = status.data?.settings;
  const demoOn = s?.sources.demo.enabled;
  const nextRun = status.data?.nextRunAt;

  return (
    <AppShell>
      <PageHead
        eyebrow={run ? `Daily list · ${auDate(run.startedAt)}` : "Daily list"}
        title={
          run ? (
            <>
              {counts.hot} hot {counts.hot === 1 ? "lead" : "leads"}
              <br />
              <span className="text-muted-foreground">{leads.length} on today's list.</span>
            </>
          ) : (
            <>Your first list is one click away.</>
          )
        }
        sub={
          s?.schedule.enabled ? (
            <>
              Pulled automatically every day at {formatTime(s.schedule.time)}
              {nextRun ? <> · next {auDateTime(nextRun)}</> : null}
            </>
          ) : (
            <>Daily pull is paused — turn it on in <Link href="/settings" className="underline underline-offset-4">Settings</Link>.</>
          )
        }
        actions={
          <>
            <button className="pill pill-dark" onClick={runNow} disabled={running}>
              <Play size={15} /> {running ? "Pulling…" : "Run now"}
            </button>
            {run && (
              <a className="pill pill-outline" href={`/api/list.csv?run=${run.id}`}>
                <Download size={15} /> CSV
              </a>
            )}
          </>
        }
      />

      {demoOn && (
        <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-border px-5 py-4 text-sm md:flex-row md:items-center md:justify-between">
          <p className="text-muted-foreground">
            <span className="font-medium text-black">Demo source is on.</span> Leads marked DEMO use invented street names so you can test the
            workflow. Connect a real source and switch demo off in Settings.
          </p>
          <Link href="/settings" className="pill pill-outline !py-1.5 shrink-0">
            Connect sources
          </Link>
        </div>
      )}

      {run && (
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {([
            ["Hot", counts.hot, "Act today"],
            ["Warm", counts.warm, "Worth a look"],
            ["Watch", counts.watch, "Keep an eye on"],
            ["New today", counts.new, "First seen today"],
          ] as const).map(([label, n, hint]) => (
            <div key={label} className="panel px-5 py-4">
              <p className="eyebrow">{label}</p>
              <p className="headline mt-2 text-4xl">{n}</p>
              <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
            </div>
          ))}
        </div>
      )}

      {run && (
        <div className="mb-3 flex flex-wrap items-center gap-1">
          {(["all", "hot", "warm", "watch", "new"] as Filter[]).map((f) => (
            <button key={f} className="chip capitalize" data-active={filter === f} onClick={() => setFilter(f)}>
              {f === "all" ? `All ${leads.length}` : f === "new" ? "New today" : f}
            </button>
          ))}
          <span className="ml-auto text-xs text-muted-foreground">
            Last pull {auDateTime(run.finishedAt ?? run.startedAt)} · {run.trigger}
          </span>
        </div>
      )}

      {list.loading && !list.data ? (
        <div className="panel h-48 animate-pulse" />
      ) : !run ? (
        <Empty title="No pulls yet">
          Press <b>Run now</b> to pull today's list, or wait for the daily run. With the demo source on you'll see sample leads immediately.
        </Empty>
      ) : shown.length === 0 ? (
        <Empty title="Nothing here">No leads match this filter. Everything older than {s?.freshnessDays ?? 14} days drops off automatically.</Empty>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-white">
          {shown.map((l) => (
            <LeadRow key={l.id} lead={l} isNew={newIds.has(l.id)} onChange={updateLead} />
          ))}
        </div>
      )}

      {run && run.errors.length > 0 && (
        <div className="mt-6 rounded-2xl border border-border px-5 py-4 text-sm">
          <p className="font-medium">Some sources had problems on the last pull</p>
          <ul className="mt-1 list-disc pl-5 text-muted-foreground">
            {run.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-10 max-w-3xl text-xs leading-relaxed text-muted-foreground">
        A garage, moving or estate sale is a prompt to review — not confirmation that anyone intends to sell. Only address-confirmed Greater
        Sydney posts from the last {s?.freshnessDays ?? 14} days make the list. Check privacy and direct-marketing rules before contacting a resident.
      </p>
    </AppShell>
  );
}
