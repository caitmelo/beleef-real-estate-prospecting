import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { SuburbRef } from "@shared/types";

export default function SuburbPicker({ value, onChange }: { value: SuburbRef[]; onChange: (v: SuburbRef[]) => void }) {
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState<SuburbRef[]>([]);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!q.trim()) {
      setOpts([]);
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/suburbs?q=${encodeURIComponent(q)}`, { signal: ctl.signal });
        const list = (await res.json()) as SuburbRef[];
        setOpts(list.filter((s) => !value.some((v) => v.name === s.name && v.postcode === s.postcode)));
        setHi(0);
        setOpen(true);
      } catch {
        /* aborted */
      }
    }, 120);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, value]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function add(s: SuburbRef) {
    onChange([...value, s]);
    setQ("");
    setOpts([]);
    inputRef.current?.focus();
  }

  return (
    <div ref={boxRef} className="relative">
      <div
        className="flex min-h-[60px] flex-wrap items-center gap-2 rounded-full border border-border bg-white py-2 pl-5 pr-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] focus-within:border-black"
        onClick={() => inputRef.current?.focus()}
      >
        <Search size={18} className="shrink-0 text-muted-foreground" />
        {value.map((s) => (
          <span key={s.name + s.postcode} className="inline-flex items-center gap-1.5 rounded-full bg-black py-1 pl-3 pr-1.5 text-[13px] font-medium text-white">
            {s.name} <span className="font-normal opacity-60">{s.postcode}</span>
            <button
              className="rounded-full p-0.5 hover:bg-white/20"
              aria-label={`Remove ${s.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onChange(value.filter((v) => v !== s));
              }}
            >
              <X size={13} />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          className="min-w-[180px] flex-1 bg-transparent py-1.5 text-[16px] outline-none placeholder:text-muted-foreground"
          placeholder={value.length ? "Add another suburb…" : "Type a suburb or postcode, e.g. Hurstville"}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => opts.length && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, opts.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            else if (e.key === "Enter" && opts[hi]) { e.preventDefault(); add(opts[hi]); }
            else if (e.key === "Backspace" && !q && value.length) onChange(value.slice(0, -1));
          }}
          aria-label="Suburbs"
        />
      </div>
      {open && opts.length > 0 && (
        <ul className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-72 overflow-auto rounded-2xl border border-border bg-white py-1.5 shadow-lg">
          {opts.map((s, i) => (
            <li key={s.name + s.postcode}>
              <button
                className={`flex w-full items-center justify-between px-5 py-2.5 text-left text-sm ${i === hi ? "bg-muted" : ""}`}
                onMouseEnter={() => setHi(i)}
                onClick={() => add(s)}
              >
                <span className="font-medium">{s.name}</span>
                <span className="text-muted-foreground">
                  NSW {s.postcode}
                  {s.lga ? ` · ${s.lga}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
