import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";

const NAV = [
  { href: "/", label: "Today" },
  { href: "/leads", label: "All leads" },
  { href: "/candidates", label: "Needs address" },
  { href: "/runs", label: "History" },
  { href: "/settings", label: "Settings" },
];

export function Wordmark() {
  return (
    <span className="text-[15px] font-semibold tracking-[0.32em] text-black select-none">
      BEL<span className="text-[12px]">e</span>EF
    </span>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  return (
    <div className="min-h-screen bg-white text-black">
      <header className="sticky top-0 z-30 border-b border-border bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5 md:px-8">
          <Link href="/" className="shrink-0">
            <Wordmark />
          </Link>
          <nav className="flex items-center gap-0.5 overflow-x-auto">
            {NAV.map((n) => {
              const active = n.href === "/" ? loc === "/" : loc.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`rounded-[10px] px-3 py-1.5 text-sm transition-colors whitespace-nowrap ${
                    active ? "text-black bg-muted font-medium" : "text-muted-foreground hover:text-black"
                  }`}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>
          <span className="ml-auto hidden text-sm text-muted-foreground md:block">Prospecting</span>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-24 md:px-8">{children}</main>
    </div>
  );
}

export function PageHead({ eyebrow, title, sub, actions }: { eyebrow: string; title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <section className="flex flex-col gap-6 pt-12 pb-8 md:flex-row md:items-end md:justify-between md:pt-16">
      <div className="max-w-2xl">
        <p className="eyebrow mb-3">{eyebrow}</p>
        <h1 className="headline text-4xl md:text-[56px]">{title}</h1>
        {sub && <p className="mt-4 text-lg text-muted-foreground md:text-xl">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </section>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="panel px-6 py-14 text-center">
      <p className="text-lg font-medium">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}
