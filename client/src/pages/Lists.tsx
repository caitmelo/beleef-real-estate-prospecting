// All leads, candidates (needs address) and run history.
import { useState } from "react";
import { ArrowUpRight, Download } from "lucide-react";
import type { Lead, LeadStatus } from "@shared/types";
import AppShell, { Empty, PageHead } from "@/components/AppShell";
import LeadRow from "@/components/LeadRow";
import { api, auDate, auDateTime, useLoad } from "@/lib/api";

const STATUS_FILTERS: ("All" | LeadStatus)[] = ["All", "Ready for review", "Qualified", "Contacted", "Listed", "Cold", "Excluded"];

export function AllLeads() {
  const { data, setData, loading } = useLoad(api.leads);
  const [status, setStatus] = useState<(typeof STATUS_FILTERS)[number]>("All");
  const [q, setQ] = useState("");
  const leads = (data ?? []).filter(
    (l) => (status === "All" || l.status === status) && (!q || `${l.canonicalAddress} ${l.signalType}`.toLowerCase().includes(q.toLowerCase())),
  );
  const update = (l: Lead) => setData((d) => d?.map((x) => (x.id === l.id ? l : x)) ?? d);
  return (
    <AppShell>
      <PageHead eyebrow="Pipeline" title="All leads" sub="Every address-confirmed property the system has found, including cold ones." />
      <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex flex-wrap gap-1">
          {STATUS_FILTERS.map((s) => (
            <button key={s} className="chip" data-active={status === s} onClick={() => setStatus(s)}>
              {s}
            </button>
          ))}
        </div>
        <input className="field md:ml-auto md:max-w-xs" placeholder="Search address or suburb" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {loading && !data ? (
        <div className="panel h-48 animate-pulse" />
      ) : leads.length === 0 ? (
        <Empty title="No leads yet" />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-white">
          {leads.map((l) => (
            <LeadRow key={l.id} lead={l} onChange={update} />
          ))}
        </div>
      )}
    </AppShell>
  );
}

export function Candidates() {
  const { data, loading } = useLoad(api.candidates);
  return (
    <AppShell>
      <PageHead
        eyebrow="Held back"
        title="Needs an address"
        sub="Seller signals that didn't make the list — no street address, outside Sydney, or no reliable post date. Worth a manual look."
      />
      {loading && !data ? (
        <div className="panel h-48 animate-pulse" />
      ) : !data?.length ? (
        <Empty title="Nothing held back" />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-white">
          {data.map((c) => (
            <div key={c.id} className="grid gap-2 border-b border-border px-5 py-4 last:border-b-0 md:grid-cols-[180px_1fr_auto]">
              <span className="text-[13px] font-medium">{c.reason}</span>
              <div className="min-w-0">
                <p className="text-sm">“{c.excerpt}”</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {c.source} · posted {auDate(c.publishedAt)}
                  {c.rawAddress ? ` · found “${c.rawAddress}”` : ""}
                  {c.demo ? " · demo" : ""}
                </p>
              </div>
              {c.sourceUrl && (
                <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm underline underline-offset-2">
                  Open <ArrowUpRight size={13} />
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}

export function Runs() {
  const { data, loading } = useLoad(api.runs);
  return (
    <AppShell>
      <PageHead eyebrow="History" title="Daily pulls" sub="Every run, what each source returned, and the list it produced." />
      {loading && !data ? (
        <div className="panel h-48 animate-pulse" />
      ) : !data?.length ? (
        <Empty title="No runs yet" />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-white">
          {data.map((r) => (
            <div key={r.id} className="grid gap-3 border-b border-border px-5 py-4 last:border-b-0 md:grid-cols-[200px_1fr_auto] md:items-center">
              <div>
                <p className="text-[15px] font-semibold">{auDateTime(r.startedAt)}</p>
                <p className="text-xs capitalize text-muted-foreground">{r.trigger}{r.emailed ? ` · email ${r.emailed.ok ? "sent" : "failed"}` : ""}</p>
              </div>
              <div className="text-sm text-muted-foreground">
                <span className="text-black font-medium">{r.counts.hot} hot</span> · {r.counts.listOnDay} on list · {r.counts.newLeads} new · {r.counts.candidates} held back · {r.counts.cold} too old
                <div className="mt-1 text-xs">
                  {r.sourceResults.map((s) => `${s.ok ? "✓" : "✗"} ${s.source} (${s.fetched})`).join("   ")}
                  {r.errors.length ? ` — ${r.errors.join("; ")}` : ""}
                </div>
              </div>
              <a className="pill pill-outline !py-1.5 !text-[13px]" href={`/api/list.csv?run=${r.id}`}>
                <Download size={14} /> CSV
              </a>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
