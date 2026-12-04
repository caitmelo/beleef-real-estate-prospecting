import { useEffect, useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Settings as SettingsT } from "@shared/types";
import AppShell, { PageHead } from "@/components/AppShell";
import { api, useLoad } from "@/lib/api";

function Section({ eyebrow, title, children, sub }: { eyebrow: string; title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-6 border-t border-border py-10 md:grid-cols-[280px_1fr]">
      <div>
        <p className="eyebrow mb-2">{eyebrow}</p>
        <h2 className="text-2xl font-medium tracking-tight">{title}</h2>
        {sub && <p className="mt-2 text-sm text-muted-foreground">{sub}</p>}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-border bg-white px-4 py-3">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => onChange(!on)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-black" : "bg-[#d9d9d9]"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

const Badge = ({ ok, children }: { ok: boolean; children: ReactNode }) => (
  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${ok ? "bg-black text-white" : "border border-border text-muted-foreground"}`}>{children}</span>
);

export default function Settings() {
  const status = useLoad(api.status);
  const [s, setS] = useState<SettingsT | null>(null);
  const [saving, setSaving] = useState(false);
  const [post, setPost] = useState({ text: "", url: "", publishedAt: new Date().toISOString().slice(0, 10), source: "" });

  useEffect(() => {
    if (status.data && !s) setS(structuredClone(status.data.settings));
  }, [status.data, s]);

  if (!s || !status.data) return <AppShell><div className="panel mt-16 h-64 animate-pulse" /></AppShell>;
  const integ = status.data.integrations;
  const dirty = JSON.stringify(s) !== JSON.stringify(status.data.settings);
  const set = (fn: (d: SettingsT) => void) => setS((prev) => { const d = structuredClone(prev!); fn(d); return d; });

  async function save() {
    setSaving(true);
    try {
      const next = await api.saveSettings(s!);
      status.setData(next);
      setS(structuredClone(next.settings));
      toast.success("Settings saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function importPost(runNow: boolean) {
    if (!post.text.trim()) return toast.error("Paste the post text first");
    try {
      const r = await api.importItems([{ ...post, publishedAt: post.publishedAt ? new Date(post.publishedAt + "T09:00:00+11:00").toISOString() : undefined, source: post.source || "Manual" }], runNow);
      toast.success(runNow ? `Imported and pulled — ${r.run?.counts.listOnDay ?? 0} on the list` : `Queued for the next pull`);
      setPost({ ...post, text: "", url: "" });
      status.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <AppShell>
      <PageHead
        eyebrow="Settings"
        title="How your list is built."
        actions={
          <button className="pill pill-dark" onClick={save} disabled={!dirty || saving}>
            {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
          </button>
        }
      />

      <Section eyebrow="Timer" title="Daily pull" sub="The server runs the pull at this time every day. Leave the app running (or deploy it) so the timer can fire.">
        <Toggle on={s.schedule.enabled} onChange={(v) => set((d) => { d.schedule.enabled = v; })} label="Pull a fresh list every day" />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">Time</span>
            <input type="time" className="field" value={s.schedule.time} onChange={(e) => set((d) => { d.schedule.time = e.target.value; })} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">Time zone</span>
            <select className="field" value={s.schedule.timezone} onChange={(e) => set((d) => { d.schedule.timezone = e.target.value; })}>
              {["Australia/Sydney", "Australia/Brisbane", "Australia/Melbourne", "Australia/Adelaide", "Australia/Perth"].map((z) => <option key={z}>{z}</option>)}
            </select>
          </label>
        </div>
        <Toggle
          on={s.schedule.catchUpMissedRun}
          onChange={(v) => set((d) => { d.schedule.catchUpMissedRun = v; })}
          label="Catch up missed pulls"
          hint="If the computer was asleep at pull time, run as soon as the app starts again."
        />
        <label className="block text-sm">
          <span className="mb-1 block text-muted-foreground">Freshness window (days)</span>
          <input type="number" min={1} max={60} className="field max-w-[140px]" value={s.freshnessDays} onChange={(e) => set((d) => { d.freshnessDays = Number(e.target.value); })} />
          <span className="mt-1 block text-xs text-muted-foreground">Posts older than this (by original post date) go cold and leave the list.</span>
        </label>
      </Section>

      <Section
        eyebrow="Live sources"
        title="Gumtree, Facebook & the web"
        sub={<>Keys go in the <code>.env</code> file next to the app, then restart it. Each pull searches every suburb in your area.</>}
      >
        <div className="rounded-xl border border-border bg-white p-4 text-sm">
          <div className="mb-2 flex items-center justify-between gap-3">
            <span>
              <span className="block font-medium">Google search — Gumtree, Facebook, GarageSaleFinder &amp; more</span>
              <span className="text-xs text-muted-foreground">
                Via Serper (serper.dev, 2,500 free searches to start). Uses 2 searches per suburb per pull. Add <code>SERPER_API_KEY</code>.
              </span>
            </span>
            <Badge ok={integ.serper}>{integ.serper ? "Connected" : "Not connected"}</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="accent-black" checked={s.sources.webSearch.enabled} onChange={(e) => set((d) => { d.sources.webSearch.enabled = e.target.checked; })} /> On
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Max searches per pull
              <input type="number" min={2} max={500} className="field !w-24 !py-1" value={s.sources.webSearch.maxQueriesPerRun} onChange={(e) => set((d) => { d.sources.webSearch.maxQueriesPerRun = Number(e.target.value); })} />
            </label>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-white p-4 text-sm">
          <div className="mb-1 flex items-center justify-between gap-3">
            <span>
              <span className="block font-medium">Apify — direct Gumtree &amp; Facebook collection</span>
              <span className="text-xs text-muted-foreground">
                Runs scrapers from apify.com under your own account (pay per result). Add <code>APIFY_TOKEN</code>. These read public pages only —
                check each site's terms before switching them on.
              </span>
            </span>
            <Badge ok={integ.apify}>{integ.apify ? "Connected" : "Not connected"}</Badge>
          </div>
          <div className="mt-3 space-y-3">
            {(([
              ["gumtree", "Gumtree listings", "Searches Gumtree AU for seller phrases + each suburb (moving sale, deceased estate, house for sale by owner…)."],
              ["facebookGroups", "Facebook groups (public)", "Reads recent posts from the local public groups you list below."],
              ["facebookMarketplace", "Facebook Marketplace", "Searches Sydney Marketplace for moving / garage / estate sales."],
            ]) as const).map(([key, label, hint]) => (
              <details key={key} className="rounded-lg border border-border px-3 py-2">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                  <span>
                    <span className="font-medium">{label}</span>
                    <span className="block text-xs text-muted-foreground">{hint}</span>
                  </span>
                  <label className="flex items-center gap-2 text-sm" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" className="accent-black" checked={s.sources[key].enabled} onChange={(e) => set((d) => { d.sources[key].enabled = e.target.checked; })} /> On
                  </label>
                </summary>
                <div className="mt-3 space-y-2">
                  {key === "facebookGroups" && (
                    <label className="block text-xs text-muted-foreground">
                      Local group URLs (one per line)
                      <textarea
                        className="field mt-1 min-h-[80px] font-mono text-[12px]"
                        placeholder={"https://www.facebook.com/groups/hurstvillecommunity\nhttps://www.facebook.com/groups/…"}
                        value={s.sources.facebookGroups.groupUrls.join("\n")}
                        onChange={(e) => set((d) => { d.sources.facebookGroups.groupUrls = e.target.value.split("\n"); })}
                      />
                    </label>
                  )}
                  <label className="block text-xs text-muted-foreground">
                    Apify actor
                    <input className="field mt-1 font-mono text-[12px]" value={s.sources[key].actorId} onChange={(e) => set((d) => { d.sources[key].actorId = e.target.value; })} />
                  </label>
                  <label className="block text-xs text-muted-foreground">
                    Actor input (advanced — placeholders are filled in each pull)
                    <textarea className="field mt-1 min-h-[110px] font-mono text-[12px]" value={s.sources[key].inputTemplate} onChange={(e) => set((d) => { d.sources[key].inputTemplate = e.target.value; })} />
                  </label>
                </div>
              </details>
            ))}
          </div>
        </div>
      </Section>

      <Section eyebrow="Other sources" title="Feeds, webhook & demo" sub="Every post goes through the same keyword, area and freshness checks.">
        <Toggle
          on={s.sources.demo.enabled}
          onChange={(v) => set((d) => { d.sources.demo.enabled = v; })}
          label="Demo feed"
          hint="Sample posts with invented street names — for testing only."
        />
        <button className="text-sm underline underline-offset-4 text-muted-foreground hover:text-black" onClick={async () => { await api.clearDemo(); toast.success("Demo leads removed"); }}>
          Remove existing demo leads
        </button>

        <div className="rounded-xl border border-border bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-medium">RSS / Atom feeds</p>
            <button className="pill pill-outline !py-1 !text-[13px]" onClick={() => set((d) => { d.sources.feeds.push({ id: "", name: "", url: "", enabled: true }); })}>
              <Plus size={14} /> Add feed
            </button>
          </div>
          {s.sources.feeds.length === 0 && <p className="text-xs text-muted-foreground">No feeds yet. Any RSS or Atom feed works — community noticeboards, council event feeds, or an RSS bridge for a group you manage.</p>}
          <div className="space-y-2">
            {s.sources.feeds.map((f, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[160px_1fr_auto_auto] sm:items-center">
                <input className="field" placeholder="Name" value={f.name} onChange={(e) => set((d) => { d.sources.feeds[i].name = e.target.value; })} />
                <input className="field" placeholder="https://…/feed.xml" value={f.url} onChange={(e) => set((d) => { d.sources.feeds[i].url = e.target.value; })} />
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input type="checkbox" checked={f.enabled} onChange={(e) => set((d) => { d.sources.feeds[i].enabled = e.target.checked; })} /> On
                </label>
                <button className="rounded-full p-2 hover:bg-muted" aria-label="Remove feed" onClick={() => set((d) => { d.sources.feeds.splice(i, 1); })}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-white p-4 text-sm">
          <div className="mb-1 flex items-center justify-between">
            <p className="font-medium">Webhook (Zapier, Make, Apify…)</p>
            <Badge ok={integ.ingestToken}>{integ.ingestToken ? "On" : "Off"}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            POST posts to <code className="rounded bg-muted px-1">/api/ingest</code> with header <code className="rounded bg-muted px-1">Authorization: Bearer INGEST_TOKEN</code> and a body like{" "}
            <code className="rounded bg-muted px-1">{`{"text": "...", "url": "...", "publishedAt": "2026-12-04T09:00:00+11:00", "source": "Facebook group"}`}</code>.
            {!integ.ingestToken && " Set INGEST_TOKEN in .env to switch it on."}
          </p>
        </div>
      </Section>

      <Section eyebrow="Manual" title="Add a post" sub={<>Found a post yourself? Paste it here. {status.data.inboxCount > 0 && <b>{status.data.inboxCount} waiting for the next pull.</b>}</>}>
        <textarea className="field min-h-[110px]" placeholder="e.g. Deceased estate sale — 14 Dora St, Hurstville. Sat & Sun 8am–2pm" value={post.text} onChange={(e) => setPost({ ...post, text: e.target.value })} />
        <div className="grid gap-3 sm:grid-cols-3">
          <input className="field" placeholder="Link to post (optional)" value={post.url} onChange={(e) => setPost({ ...post, url: e.target.value })} />
          <input className="field" placeholder="Where (e.g. Facebook group)" value={post.source} onChange={(e) => setPost({ ...post, source: e.target.value })} />
          <label className="text-sm">
            <input type="date" className="field" value={post.publishedAt} onChange={(e) => setPost({ ...post, publishedAt: e.target.value })} aria-label="Date posted" />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="pill pill-dark" onClick={() => importPost(true)}>Add &amp; pull now</button>
          <button className="pill pill-outline" onClick={() => importPost(false)}>Add to next pull</button>
        </div>
      </Section>

      <Section eyebrow="Checks" title="Address & listing checks">
        <Toggle
          on={s.geocoder.enabled}
          onChange={(v) => set((d) => { d.geocoder.enabled = v; })}
          label="Look up unknown suburbs (OpenStreetMap)"
          hint="Used only when a post's suburb isn't in the built-in Sydney list. Max 1 lookup per second."
        />
        <div className="flex items-center justify-between rounded-xl border border-border bg-white px-4 py-3 text-sm">
          <span>
            <span className="block font-medium">Already-listed check (Domain API)</span>
            <span className="text-xs text-muted-foreground">Flags properties already on the market. Set DOMAIN_API_KEY in .env. Without it, leads show “listing unchecked”.</span>
          </span>
          <Badge ok={integ.domain}>{integ.domain ? "Connected" : "Not connected"}</Badge>
        </div>
      </Section>

      <Section eyebrow="Delivery" title="Email the list" sub="Get the day's list in your inbox right after each pull.">
        <div className="flex items-center justify-between rounded-xl border border-border bg-white px-4 py-3 text-sm">
          <span>Mail server (SMTP_URL in .env)</span>
          <Badge ok={integ.email}>{integ.email ? "Configured" : "Not configured"}</Badge>
        </div>
        <Toggle on={s.email.enabled} onChange={(v) => set((d) => { d.email.enabled = v; })} label="Email me after every pull" />
        <div className="grid gap-3 sm:grid-cols-2">
          <input className="field" type="email" placeholder="you@agency.com.au" value={s.email.to} onChange={(e) => set((d) => { d.email.to = e.target.value; })} />
          <select className="field" value={s.email.minPriority} onChange={(e) => set((d) => { d.email.minPriority = e.target.value as SettingsT["email"]["minPriority"]; })}>
            <option value="hot">Hot leads only</option>
            <option value="warm">Hot + warm</option>
            <option value="watch">Everything on the list</option>
          </select>
        </div>
        <button
          className="pill pill-outline"
          disabled={dirty}
          title={dirty ? "Save first" : undefined}
          onClick={async () => {
            try {
              const r = await api.testEmail();
              r.ok ? toast.success(`Sent to ${r.to}`) : toast.error(r.error ?? "Failed");
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
        >
          Send test email
        </button>
      </Section>
    </AppShell>
  );
}
