import { Link } from "wouter";
import { copy, sampleNotes } from "./leadsCopy";

export default function Sample() {
  return (
    <div className="leads-ui min-h-screen bg-white">
      <header className="border-b border-border">
        <div className="container flex items-center justify-between py-4">
          <Link
            href="/"
            className="text-xs font-semibold uppercase tracking-[0.22em]"
          >
            {copy.brand}
          </Link>
          <Link
            href="/"
            className="text-[11px] uppercase tracking-[0.14em] text-neutral-500"
          >
            {copy.back}
          </Link>
        </div>
      </header>
      <main className="container max-w-3xl py-10">
        <p className="text-[11px] uppercase tracking-[0.16em] text-neutral-500">
          {copy.modeSample}
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">
          {copy.sampleTitle}
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-neutral-600">
          {copy.sampleIntro}
        </p>
        <div className="mt-8 border border-border">
          {sampleNotes.map(note => (
            <section
              key={note.id}
              id={note.id}
              className="border-b border-border px-4 py-4 last:border-b-0"
            >
              <h2 className="text-base font-semibold">{note.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-neutral-600">
                {note.body}
              </p>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
