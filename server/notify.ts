// Email digest + CSV export.
import nodemailer from "nodemailer";
import type { Lead, Priority, Run, Settings } from "../shared/types";
import { PRIORITY_RANK } from "./rules/scoring";

export function smtpConfigured(): boolean {
  return Boolean(process.env.SMTP_URL);
}

/** DD/MM/YYYY in Sydney time (agent-facing date format). */
export function auDate(iso: string | undefined, tz = "Australia/Sydney"): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-AU", { timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function sendDigest(run: Run, leads: Record<string, Lead>, s: Settings): Promise<NonNullable<Run["emailed"]>> {
  const to = s.email.to;
  if (!smtpConfigured()) return { ok: false, to, error: "SMTP_URL not set on the server" };
  const min = PRIORITY_RANK[s.email.minPriority as Priority];
  const list = run.leadIds.map((id) => leads[id]).filter((l) => l && PRIORITY_RANK[l.priority] <= min);
  const appUrl = process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`;
  const rows = list
    .map(
      (l) => `<tr>
  <td style="padding:12px 8px;border-bottom:1px solid #e6e6e6;vertical-align:top"><span style="display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:600;${l.priority === "hot" ? "background:#000;color:#fff" : "border:1px solid #e6e6e6;color:#595959"}">${l.priority.toUpperCase()} ${l.score}</span></td>
  <td style="padding:12px 8px;border-bottom:1px solid #e6e6e6"><div style="font-weight:600;color:#000">${esc(l.canonicalAddress)}${l.demo ? " <span style='color:#999;font-weight:400'>(demo)</span>" : ""}</div>
  <div style="color:#595959;font-size:13px;margin-top:4px">${esc(l.signalType)} · posted ${auDate(l.publishedAt)} · ${run.newLeadIds.includes(l.id) ? "<b>NEW</b>" : "seen before"}</div>
  <div style="color:#595959;font-size:13px;margin-top:4px">“${esc(l.evidenceExcerpt)}”</div></td>
</tr>`,
    )
    .join("");
  const html = `<div style="font-family:Inter,system-ui,sans-serif;max-width:680px;margin:auto;color:#000">
<p style="letter-spacing:.3em;font-size:12px;font-weight:600">BELeEF</p>
<h1 style="font-size:28px;letter-spacing:-.6px;font-weight:600;margin:8px 0">Today's prospecting list</h1>
<p style="color:#595959">${auDate(run.startedAt)} · ${run.counts.hot} hot · ${run.counts.listOnDay} on the list · ${run.counts.newLeads} new since last run</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">${rows || `<tr><td style="color:#595959;padding:16px 0">No leads at or above “${s.email.minPriority}” today.</td></tr>`}</table>
<p style="margin-top:24px"><a href="${appUrl}" style="background:#000;color:#fff;padding:10px 22px;border-radius:999px;text-decoration:none;font-size:14px">Open dashboard</a></p>
<p style="color:#999;font-size:12px;margin-top:24px">Seller signals are prompts to review, not confirmation that anyone intends to sell. Check privacy and direct-marketing obligations before contacting a resident.</p>
</div>`;
  try {
    const transport = nodemailer.createTransport(process.env.SMTP_URL);
    await transport.sendMail({
      from: process.env.SMTP_FROM || "BELeEF Prospecting <no-reply@localhost>",
      to,
      subject: `BELeEF leads ${auDate(run.startedAt)} — ${run.counts.hot} hot, ${run.counts.newLeads} new`,
      html,
    });
    return { ok: true, to };
  } catch (e) {
    return { ok: false, to, error: (e as Error).message };
  }
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function leadsToCsv(list: Lead[], newIds: string[] = []): string {
  const header = ["Priority", "Score", "Address", "Address level", "Suburb", "Postcode", "Signal", "Keywords", "Posted (DD/MM/YYYY)", "New today", "Listing check", "Status", "Sources", "Source link", "Evidence", "Why this score", "Notes", "Demo"];
  const rows = list.map((l) => [
    l.priority.toUpperCase(), l.score, l.canonicalAddress, l.addressLevel === "suburb" ? "Suburb only" : "Street", l.suburb, l.postcode, l.signalType, l.matchedKeywords.join("; "),
    l.dateApprox ? `~${auDate(l.publishedAt)} (found)` : auDate(l.publishedAt), newIds.includes(l.id) ? "Yes" : "", l.listingStatus.replace("_", " "), l.status,
    [...new Set(l.sources.map((s) => s.source))].join("; "), l.sources.find((s) => s.sourceUrl)?.sourceUrl ?? "",
    l.evidenceExcerpt, l.priorityReasons.join("; "), l.notes, l.demo ? "Yes" : "",
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
