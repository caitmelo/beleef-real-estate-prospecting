import { useEffect, useMemo, useState } from "react";
import { buildDemoRun } from "@shared/demoRecords";
import { callScript, letterboxNote, whySentence } from "@shared/outreach";
import type { Lead } from "@shared/prospecting";
import {
  canonicalSuburb,
  leadsForSuburbs,
  suburbFromQuery,
  suggestSuburbs,
} from "@shared/suburbs";
import { copy } from "./leadsCopy";

interface SavedSearch {
  suburbs: string[];
  includeSurrounding: boolean;
}

const STORAGE_KEY = "beleef.savedSearch";

function readStored(): SavedSearch {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { suburbs: [], includeSurrounding: false };
    const parsed = JSON.parse(raw) as SavedSearch;
    return {
      suburbs: Array.isArray(parsed.suburbs) ? parsed.suburbs : [],
      includeSurrounding: parsed.includeSurrounding === true,
    };
  } catch {
    return { suburbs: [], includeSurrounding: false };
  }
}

function writeStored(search: SavedSearch) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(search));
}

async function apiIsLive(): Promise<boolean> {
  try {
    const health = await fetch("/api/health");
    const type = health.headers.get("content-type") ?? "";
    return health.ok && type.includes("json");
  } catch {
    return false;
  }
}

function printNote(text: string) {
  const frame = window.open("", "_blank", "noopener,noreferrer");
  if (!frame) return;
  const safe = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  frame.document.write(
    `<!doctype html><html><head><title>${copy.letterbox}</title><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap" rel="stylesheet"><style>body{font-family:Inter,sans-serif;color:#111;margin:48px;font-size:18px;line-height:1.5}</style></head><body><p>${safe}</p></body></html>`
  );
  frame.document.close();
  frame.focus();
  frame.print();
}

export default function Leads() {
  const [online, setOnline] = useState(false);
  const [leads, setLeads] = useState<Lead[]>(() =>
    buildDemoRun(new Date(), "startup", "preview").leads
  );
  const [query, setQuery] = useState("");
  const [chips, setChips] = useState<string[]>([]);
  const [surrounding, setSurrounding] = useState(false);
  const [active, setActive] = useState<SavedSearch | null>(null);
  const [hint, setHint] = useState("");
  const [open, setOpen] = useState<{
    id: string;
    panel: "call" | "note";
  } | null>(null);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const live = await apiIsLive();
        if (cancelled) return;
        if (!live) {
          const saved = readStored();
          if (saved.suburbs.length > 0) {
            setChips(saved.suburbs);
            setSurrounding(saved.includeSurrounding);
            setActive(saved);
          }
          return;
        }
        setOnline(true);
        const latest = await fetch("/api/runs/latest");
        const latestType = latest.headers.get("content-type") ?? "";
        if (latest.ok && latestType.includes("json")) {
          const run = (await latest.json()) as { leads?: Lead[] };
          if (!cancelled && Array.isArray(run.leads) && run.leads.length > 0) {
            setLeads(run.leads);
          }
        }
        const savedResponse = await fetch("/api/search");
        const savedType = savedResponse.headers.get("content-type") ?? "";
        if (savedResponse.ok && savedType.includes("json")) {
          const saved = (await savedResponse.json()) as SavedSearch;
          if (!cancelled && Array.isArray(saved.suburbs) && saved.suburbs.length > 0) {
            setChips(saved.suburbs);
            setSurrounding(saved.includeSurrounding === true);
            setActive({
              suburbs: saved.suburbs,
              includeSurrounding: saved.includeSurrounding === true,
            });
          }
        }
      } catch {
        if (!cancelled) setOnline(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const suggestions = useMemo(() => {
    return suggestSuburbs(query).filter(
      suburb => !chips.some(chip => chip.toLowerCase() === suburb.toLowerCase())
    );
  }, [query, chips]);

  const results = useMemo(() => {
    if (!active || active.suburbs.length === 0) return [];
    return leadsForSuburbs(leads, active.suburbs, active.includeSurrounding);
  }, [leads, active]);

  function addChip(name: string) {
    const canonical = canonicalSuburb(name);
    if (!canonical) return;
    setChips(current =>
      current.some(chip => chip.toLowerCase() === canonical.toLowerCase())
        ? current
        : [...current, canonical]
    );
    setQuery("");
    setHint("");
  }

  function removeChip(name: string) {
    setChips(current => current.filter(chip => chip !== name));
  }

  async function search() {
    const typed = suburbFromQuery(query);
    const suburbs = typed && !chips.some(chip => chip.toLowerCase() === typed.toLowerCase())
      ? [...chips, typed]
      : [...chips];
    if (suburbs.length === 0) {
      setHint(copy.choose);
      return;
    }
    const saved = { suburbs, includeSurrounding: surrounding };
    setChips(suburbs);
    setActive(saved);
    setQuery("");
    setHint("");
    setOpen(null);
    if (!online) {
      writeStored(saved);
      return;
    }
    try {
      const response = await fetch("/api/search", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(saved),
      });
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.includes("json")) writeStored(saved);
    } catch {
      setOnline(false);
      writeStored(saved);
    }
  }

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
    } catch {
      setCopied("");
    }
  }

  return (
    <div className="leads-ui min-h-screen bg-white text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl items-center px-4 py-5">
          <span className="text-xs font-semibold uppercase tracking-[0.22em]">
            {copy.brand}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        <form
          onSubmit={event => {
            event.preventDefault();
            void search();
          }}
        >
          {chips.length > 0 ? (
            <ul className="mb-3 flex flex-wrap gap-2">
              {chips.map(suburb => (
                <li key={suburb}>
                  <button
                    type="button"
                    onClick={() => removeChip(suburb)}
                    aria-label={`${copy.remove} ${suburb}`}
                    className="border border-foreground px-3 py-1.5 text-sm"
                  >
                    {suburb} ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <input
                value={query}
                onChange={event => {
                  setQuery(event.target.value);
                  setHint("");
                }}
                placeholder={copy.suburbPlaceholder}
                aria-label={copy.suburbPlaceholder}
                autoComplete="off"
                className="w-full border border-foreground px-4 py-3 text-base outline-none"
              />
            </div>
            <button
              type="submit"
              className="relative z-20 bg-foreground px-6 py-3 text-sm font-medium uppercase tracking-[0.14em] text-background"
            >
              {copy.search}
            </button>
          </div>
          {suggestions.length > 0 ? (
            <ul className="mt-2 border border-foreground bg-white">
              {suggestions.map(suburb => (
                <li key={suburb}>
                  <button
                    type="button"
                    onClick={() => addChip(suburb)}
                    className="block w-full px-4 py-3 text-left text-sm hover:bg-neutral-100"
                  >
                    {suburb}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <label className="mt-4 flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={surrounding}
              onChange={event => setSurrounding(event.target.checked)}
              className="h-4 w-4 accent-black"
            />
            {copy.surrounding}
          </label>
          {hint ? <p className="mt-3 text-sm">{hint}</p> : null}
        </form>

        {!active ? (
          <p className="mt-10 text-sm text-neutral-600">{copy.prompt}</p>
        ) : null}

        {active && results.length === 0 ? (
          <p className="mt-10 text-sm text-neutral-600">{copy.empty}</p>
        ) : null}

        <div className="mt-8 space-y-4">
          {active
            ? results.map(lead => {
                const script = callScript(lead);
                const note = letterboxNote(lead);
                const showCall = open?.id === lead.id && open.panel === "call";
                const showNote = open?.id === lead.id && open.panel === "note";
                return (
                  <article
                    key={lead.id}
                    className="border border-foreground p-5"
                  >
                    <h2 className="text-xl font-semibold leading-snug">
                      {lead.canonicalAddress}
                    </h2>
                    <p className="mt-3 text-base leading-relaxed">
                      {whySentence(lead)}
                    </p>
                    {lead.contactName ? (
                      <p className="mt-3 text-base">{lead.contactName}</p>
                    ) : null}
                    {lead.dataMode === "demo" ? (
                      <p className="mt-1 text-xs uppercase tracking-[0.14em] text-neutral-500">
                        {copy.fictional}
                      </p>
                    ) : null}
                    <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() =>
                          setOpen(
                            showCall ? null : { id: lead.id, panel: "call" }
                          )
                        }
                        className={`px-4 py-4 text-sm font-medium uppercase tracking-[0.12em] ${
                          showCall
                            ? "bg-foreground text-background"
                            : "border border-foreground"
                        }`}
                      >
                        {copy.call}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setOpen(
                            showNote ? null : { id: lead.id, panel: "note" }
                          )
                        }
                        className={`px-4 py-4 text-sm font-medium uppercase tracking-[0.12em] ${
                          showNote
                            ? "bg-foreground text-background"
                            : "border border-foreground"
                        }`}
                      >
                        {copy.letterbox}
                      </button>
                    </div>
                    {showCall ? (
                      <p className="mt-4 text-base leading-relaxed">{script}</p>
                    ) : null}
                    {showNote ? (
                      <div className="mt-4">
                        <p className="text-base leading-relaxed">{note}</p>
                        <div className="mt-4 flex gap-2">
                          <button
                            type="button"
                            onClick={() => printNote(note)}
                            className="border border-foreground px-4 py-3 text-sm uppercase tracking-[0.12em]"
                          >
                            {copy.print}
                          </button>
                          <button
                            type="button"
                            onClick={() => void copyText(lead.id, note)}
                            className="border border-foreground px-4 py-3 text-sm uppercase tracking-[0.12em]"
                          >
                            {copied === lead.id ? copy.copied : copy.copy}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })
            : null}
        </div>
      </main>
    </div>
  );
}
