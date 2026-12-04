import { useCallback, useEffect, useState } from "react";
import type { Candidate, ImportItem, Lead, Run, Settings, Status } from "@shared/types";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return body as T;
}

export const api = {
  status: () => req<Status>("/status"),
  list: (runId?: string) => req<{ run: Run | null; leads: Lead[]; newToday: string[] }>(`/list${runId ? `?run=${runId}` : ""}`),
  leads: () => req<Lead[]>("/leads"),
  candidates: () => req<Candidate[]>("/candidates"),
  runs: () => req<Run[]>("/runs"),
  runNow: () => req<Run>("/run", { method: "POST" }),
  updateLead: (id: string, patch: Partial<Pick<Lead, "status" | "notes">>) =>
    req<Lead>(`/leads/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  saveSettings: (s: Settings) => req<Status>("/settings", { method: "PUT", body: JSON.stringify(s) }),
  importItems: (items: ImportItem[], runNow: boolean) =>
    req<{ queued: number; run?: Run }>("/import", { method: "POST", body: JSON.stringify({ items, runNow }) }),
  clearDemo: () => req<{ ok: boolean }>("/clear-demo", { method: "POST" }),
  testEmail: () => req<{ ok: boolean; to: string; error?: string }>("/test-email", { method: "POST" }),
};

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fn());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}

const TZ = "Australia/Sydney";

/** DD/MM/YYYY (agent-facing format) */
export function auDate(iso?: string) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-AU", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
}

export function auDateTime(iso?: string | null) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-AU", { timeZone: TZ, weekday: "short", day: "2-digit", month: "2-digit", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function ago(iso?: string) {
  if (!iso) return "";
  const h = (Date.now() - Date.parse(iso)) / 3_600_000;
  if (h < 1) return "just now";
  if (h < 24) return `${Math.floor(h)}h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}
