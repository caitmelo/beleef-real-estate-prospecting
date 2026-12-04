import { useMemo, useState } from "react";
import type { LiveCard, LiveSearchResult } from "@shared/liveCards";
import { suburbFromQuery, suggestSuburbs } from "@shared/suburbs";
import { copy } from "./leadsCopy";

function printNote(text: string) {
  const frame = window.open("", "_blank", "noopener,noreferrer");
  if (!frame) return;
  const safe = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  frame.document.write(
    `<!doctype html><html><head><title>${copy.letterbox}</title><style>body{font-family:Inter,sans-serif;color:#111;margin:48px;font-size:18px;line-height:1.6}</style></head><body><p>${safe}</p></body></html>`
  );
  frame.document.close();
  frame.focus();
  frame.print();
}

export default function Leads() {
  const [query, setQuery] = useState("");
  const [chips, setChips] = useState<string[]>([]);
  const [surrounding, setSurrounding] = useState(false);
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<LiveSearchResult | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<{ id: string; panel: "call" | "note" } | null>(null);
  const [copied, setCopied] = useState("");

  const suggestions = useMemo(
    () =>
      suggestSuburbs(query).filter(
        suburb => !chips.some(chip => chip.toLowerCase() === suburb.toLowerCase())
      ),
    [query, chips]
  );

  function addChip(name: string) {
    const clean = name.trim();
    if (!clean) return;
    setChips(current =>
      current.some(chip => chip.toLowerCase() === clean.toLowerCase())
        ? current
        : [...current, clean]
    );
    setQuery("");
    setError("");
  }

  async function search() {
    const typed = suburbFromQuery(query) || query.trim();
    const suburbs =
      typed && !chips.some(chip => chip.toLowerCase() === typed.toLowerCase())
        ? [...chips, typed]
        : [...chips];
    if (suburbs.length === 0) {
      setError(copy.choose);
      return;
    }
    setChips(suburbs);
    setQuery("");
    setSearching(true);
    setError("");
    setOpen(null);
    try {
      const response = await fetch(
        `/api/leads?suburbs=${encodeURIComponent(suburbs.join(","))}&surrounding=${surrounding ? "1" : "0"}`
      );
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.includes("json")) {
        setError(copy.unreachable);
        setResult(null);
        return;
      }
      setResult((await response.json()) as LiveSearchResult);
    } catch {
      setError(copy.unreachable);
      setResult(null);
    } finally {
      setSearching(false);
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
          <span className="text-xs font-semibold uppercase tracking-[0.22em]">{copy.brand}</span>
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
                    onClick={() => setChips(current => current.filter(chip => chip !== suburb))}
                    className="border border-foreground px-3 py-1.5 text-sm"
                  >
                    {suburb} ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={copy.suburbPlaceholder}
              aria-label={copy.suburbPlaceholder}
              autoComplete="off"
              className="w-full border border-foreground px-4 py-3 text-base outline-none"
            />
            <button
              type="submit"
              disabled={searching}
              className="bg-foreground px-6 py-3 text-sm font-medium uppercase tracking-[0.14em] text-background disabled:opacity-60"
            >
              {searching ? copy.searching : copy.search}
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
        </form>

        {error ? <p className="mt-6 text-sm">{error}</p> : null}
        {searching ? <p className="mt-6 text-sm text-neutral-600">{copy.searching}</p> : null}

        {result ? (
          <div className="mt-6 space-y-2 text-sm text-neutral-700">
            {result.sources.map(source => (
              <p key={source.name}>
                {source.name}: {source.detail}
              </p>
            ))}
          </div>
        ) : null}

        <div className="mt-6 space-y-4">
          {(result?.cards ?? []).map((card: LiveCard) => {
            const showCall = open?.id === card.id && open.panel === "call";
            const showNote = open?.id === card.id && open.panel === "note";
            return (
              <article key={card.id} className="border border-foreground p-5">
                <h2 className="text-2xl font-semibold leading-tight tracking-tight">{card.address}</h2>
                {card.addressNote ? (
                  <p className="mt-2 text-xs uppercase tracking-[0.12em] text-neutral-500">
                    {card.addressNote}
                  </p>
                ) : null}
                <p className="mt-3 text-base leading-relaxed">{card.why}</p>
                <p className="mt-2 text-sm text-neutral-600">{card.dateLabel}</p>
                <a
                  href={card.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-sm underline"
                >
                  {card.sourceName}
                </a>
                <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setOpen(showCall ? null : { id: card.id, panel: "call" })}
                    className={`px-4 py-4 text-sm font-medium uppercase tracking-[0.12em] ${
                      showCall ? "bg-foreground text-background" : "border border-foreground"
                    }`}
                  >
                    {copy.call}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(showNote ? null : { id: card.id, panel: "note" })}
                    className={`px-4 py-4 text-sm font-medium uppercase tracking-[0.12em] ${
                      showNote ? "bg-foreground text-background" : "border border-foreground"
                    }`}
                  >
                    {copy.letterbox}
                  </button>
                </div>
                {showCall ? <p className="mt-4 text-base leading-relaxed">{card.script}</p> : null}
                {showNote ? (
                  <div className="mt-4">
                    <p className="text-base leading-relaxed">{card.note}</p>
                    <div className="mt-4 flex gap-2">
                      <button
                        type="button"
                        onClick={() => printNote(card.note)}
                        className="border border-foreground px-4 py-3 text-sm uppercase tracking-[0.12em]"
                      >
                        {copy.print}
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyText(card.id, card.note)}
                        className="border border-foreground px-4 py-3 text-sm uppercase tracking-[0.12em]"
                      >
                        {copied === card.id ? copy.copied : copy.copy}
                      </button>
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
}
