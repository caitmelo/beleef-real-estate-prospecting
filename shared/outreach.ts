import { SIGNAL_WEIGHTS, type Lead } from "./prospecting";

export function whySentence(lead: Lead): string {
  const best = [...lead.signals].sort(
    (a, b) => SIGNAL_WEIGHTS[b.type] - SIGNAL_WEIGHTS[a.type]
  )[0];
  return (
    best?.summary ?? "This home has a fresh reason to start a conversation."
  );
}

export function callScript(lead: Lead): string {
  const hello = lead.contactName ? `Hello ${lead.contactName}.` : "Hello.";
  const fictional =
    lead.dataMode === "demo" ? " This script is a fictional sample." : "";
  return `${hello} I am calling from BELeEF about ${lead.canonicalAddress}. ${whySentence(lead)} Would you like a short chat about selling?${fictional}`;
}

export function letterboxNote(lead: Lead): string {
  const fictional =
    lead.dataMode === "demo" ? " This note is a fictional sample." : "";
  return `Hello from BELeEF. ${whySentence(lead)} If you want to talk about ${lead.canonicalAddress}, your local BELeEF agent can help.${fictional}`;
}
