import { useState } from "react";
import { ArrowUpRight, ChevronDown, MapPin } from "lucide-react";
import { toast } from "sonner";
import type { Lead, LeadStatus, Priority } from "@shared/types";
import { ago, api, auDate } from "@/lib/api";

const STATUSES: LeadStatus[] = ["Ready for review", "Qualified", "Contacted", "Listed", "Cold", "Excluded"];

export function PriorityPill({ p, score }: { p: Priority; score?: number }) {
  const cls =
    p === "hot"
      ? "bg-black text-white"
      : p === "warm"
        ? "bg-[#e9e9e9] text-black"
        : "border border-border text-muted-foreground bg-white";
  return (
    <span className={`inline-flex min-w-[74px] items-center justify-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-[0.06em] uppercase ${cls}`}>
      {p}
      {score != null && <span className="font-normal opacity-70">{score}</span>}
    </span>
  );
}

const listingLabel: Record<Lead["listingStatus"], string> = {
  not_found: "Not listed",
  listed: "Listed for sale",
  unverified: "Listing unchecked",
};

export default function LeadRow({ lead, isNew, onChange }: { lead: Lead; isNew?: boolean; onChange?: (l: Lead) => void }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState(lead.notes);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lead.canonicalAddress)}`;
  const firstLink = lead.sources.find((s) => s.sourceUrl)?.sourceUrl;

  async function patch(p: Partial<Pick<Lead, "status" | "notes">>) {
    try {
      const updated = await api.updateLead(lead.id, p);
      onChange?.(updated);
      toast.success(p.status ? `Marked “${p.status}”` : "Notes saved");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="border-b border-border last:border-b-0">
      <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-4 py-4 md:grid-cols-[auto_1fr_auto] md:px-5">
        <div className="pt-0.5">
          <PriorityPill p={lead.priority} score={lead.score} />
        </div>
        <button className="min-w-0 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] font-semibold leading-tight">{lead.canonicalAddress}</span>
            {isNew && <span className="rounded-full bg-black px-2 py-0.5 text-[10px] font-semibold tracking-wider text-white">NEW</span>}
            {lead.addressLevel === "suburb" && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium tracking-wider text-muted-foreground">STREET UNKNOWN</span>}
            {lead.demo && <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium tracking-wider text-muted-foreground">DEMO</span>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-muted-foreground">
            <span className="text-black">{lead.signalType}</span>
            <span>{lead.dateApprox ? `Found ${auDate(lead.publishedAt)} · exact post date unknown` : `Posted ${auDate(lead.publishedAt)} · ${ago(lead.publishedAt)}`}</span>
            <span>{[...new Set(lead.sources.map((s) => s.source.replace(/^Web search · /, "")))].join(", ")}</span>
            {lead.addressLevel !== "suburb" && <span>{listingLabel[lead.listingStatus]}</span>}
            {lead.sources.length > 1 && <span>{lead.sources.length} sources</span>}
          </div>
          <p className="mt-1.5 line-clamp-1 text-[13px] text-muted-foreground">“{lead.evidenceExcerpt}”</p>
        </button>
        <div className="col-span-2 flex items-center gap-2 md:col-span-1 md:justify-end">
          <select
            className="rounded-full border border-border bg-white px-3 py-1.5 text-[13px]"
            value={lead.status}
            onChange={(e) => patch({ status: e.target.value as LeadStatus })}
            aria-label="Lead status"
          >
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button className="rounded-full p-2 hover:bg-muted" onClick={() => setOpen((o) => !o)} aria-label="Details">
            <ChevronDown size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>

      {open && (
        <div className="grid gap-6 bg-card px-4 pb-6 pt-2 md:grid-cols-3 md:px-5 md:pl-[115px]">
          <div className="md:col-span-2 space-y-4">
            <div>
              <p className="eyebrow mb-2">Evidence</p>
              <ul className="space-y-2">
                {lead.sources.map((s) => (
                  <li key={s.source + s.sourceRecordId} className="rounded-xl border border-border bg-white p-3 text-sm">
                    <div className="mb-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                      <span>{s.source} · {auDate(s.publishedAt)}</span>
                      {s.sourceUrl && (
                        <a href={s.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-black underline underline-offset-2">
                          Open post <ArrowUpRight size={12} />
                        </a>
                      )}
                    </div>
                    “{s.excerpt}”
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="eyebrow mb-2">Your notes</p>
              <textarea className="field min-h-[72px]" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Door-knock Saturday, letterbox drop…" />
              {notes !== lead.notes && (
                <button className="pill pill-dark mt-2 !py-1.5 !text-[13px]" onClick={() => patch({ notes })}>
                  Save notes
                </button>
              )}
            </div>
          </div>
          <div className="space-y-4 text-sm">
            <div>
              <p className="eyebrow mb-2">Why this score</p>
              <ul className="space-y-1 text-muted-foreground">
                {lead.priorityReasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="eyebrow mb-2">Checks</p>
              <ul className="space-y-1 text-muted-foreground">
                <li>{lead.addressLevel === "suburb" ? `Suburb from ${lead.addressMethod} — no street address in the post` : `Address via ${lead.addressMethod}`}</li>
                {lead.addressLevel !== "suburb" && <li>{lead.listingNote ?? listingLabel[lead.listingStatus]}</li>}
                <li>First seen {auDate(lead.firstSeenAt)}</li>
              </ul>
            </div>
            <div className="flex flex-wrap gap-2">
              <a className="pill pill-outline !py-1.5 !text-[13px]" href={mapsUrl} target="_blank" rel="noopener noreferrer">
                <MapPin size={14} /> Map
              </a>
              {lead.listingSourceUrl && (
                <a className="pill pill-outline !py-1.5 !text-[13px]" href={lead.listingSourceUrl} target="_blank" rel="noopener noreferrer">
                  Listing <ArrowUpRight size={14} />
                </a>
              )}
              {firstLink && (
                <a className="pill pill-outline !py-1.5 !text-[13px]" href={firstLink} target="_blank" rel="noopener noreferrer">
                  Source <ArrowUpRight size={14} />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
