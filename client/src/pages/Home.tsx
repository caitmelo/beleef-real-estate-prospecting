/**
 * BELeEF Neighbourhood Intelligence Dashboard
 * Design: Clean White Intelligence — Swiss editorial meets property tech
 * Palette: Pure white bg, near-black text, urgency via contrast not colour
 * Typography: DM Sans (display + body) + DM Mono (labels/meta)
 * Layout: Full-width header + asymmetric 2-col grid (sidebar + main)
 * UX: Flat — all alerts visible at once, no accordions, no nested dropdowns
 */

import { useState } from "react";
import {
  ArrowUpRight,
  Building2,
  Car,
  CheckCircle2,
  CloudRain,
  FileText,
  Home as HomeIcon,
  MapPin,
  Newspaper,
  RefreshCw,
  Shield,
  Trash2,
  Users,
  Zap,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────────────

type Urgency = "high" | "medium" | "low";

interface Alert {
  id: string;
  category: string;
  type: string;
  icon: React.ReactNode;
  headline: string;
  detail: string;
  urgency: Urgency;
  date: string;
  source: string;
  sourceUrl: string;
  dataAvailable: boolean;
}

// ─── Category display order ───────────────────────────────────────────────────

const CATEGORY_ORDER = [
  "Safety",
  "Infrastructure",
  "Property",
  "Council",
  "Environment",
  "Lifestyle",
];

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  Safety: <Shield size={12} />,
  Infrastructure: <Zap size={12} />,
  Property: <HomeIcon size={12} />,
  Council: <Users size={12} />,
  Environment: <CloudRain size={12} />,
  Lifestyle: <Newspaper size={12} />,
};

// Historical June 2026 prototype snapshot. Not current or reverified data.
// Production freshness enforcement and source adapters are not implemented.

const ALERTS: Alert[] = [
  {
    id: "safety-forum",
    category: "Safety",
    type: "Community Safety",
    icon: <Shield size={12} />,
    headline: "Georges River Community Safety Forum — tonight 6–7pm, Civic Theatre",
    detail:
      "St George Police and Georges River Council will share local safety issues and crime prevention strategies, followed by a Q&A. Free to attend — register via the Council website.",
    urgency: "medium",
    date: "25/06/2026",
    source: "Georges River Council",
    sourceUrl: "https://www.facebook.com/groups/333421575038758/posts/1549040580143512/",
    dataAvailable: true,
  },
  {
    id: "outage-cook-st",
    category: "Infrastructure",
    type: "Power Outage",
    icon: <Zap size={12} />,
    headline: "Ausgrid outage — Cook Street Hurstville (~500m away)",
    detail:
      "Reported 24 June 2026. A local business on Cook Street closed and will reopen Saturday 27 June. Check the Ausgrid outage map to confirm if your address is affected.",
    urgency: "medium",
    date: "24/06/2026",
    source: "Ausgrid / Mortdale Village Community",
    sourceUrl: "https://www.ausgrid.com.au/outages",
    dataAvailable: true,
  },
  {
    id: "traffic",
    category: "Infrastructure",
    type: "Traffic",
    icon: <Car size={12} />,
    headline: "No incidents on Princes Highway or Forest Road",
    detail:
      "Live Traffic NSW reports no current incidents, road closures, or accidents near Hurstville NSW 2220 as of 25 June 2026.",
    urgency: "low",
    date: "25/06/2026",
    source: "Live Traffic NSW",
    sourceUrl: "https://www.livetraffic.com",
    dataAvailable: true,
  },
  {
    id: "nearby-sale",
    category: "Property",
    type: "Nearby Sale",
    icon: <HomeIcon size={12} />,
    headline: "26 Barnards Ave sold 23 Jun — 6 bed, 632m², ~400m away",
    detail:
      "Sold by Ray White Hurstville. Previously sold Sep 2024 for $1,850,000. Hurstville 5+ bed median is $2,705,000 (+5.7% past 12 months).",
    urgency: "medium",
    date: "23/06/2026",
    source: "property.com.au",
    sourceUrl: "https://www.property.com.au/nsw/hurstville-2220/barnards-ave/26-pid-116472/",
    dataAvailable: true,
  },
  {
    id: "property-value",
    category: "Property",
    type: "Valuation",
    icon: <HomeIcon size={12} />,
    headline: "Your property value up 74.9% since Jan 2024 sale",
    detail:
      "Last sold 18 Jan 2024 for $1,570,000 (Ausrealty). Estimated rental income: $1,655/wk. Hurstville house median $2,120,000, up 11.4% past 12 months.",
    urgency: "low",
    date: "22/06/2026",
    source: "realestate.com.au",
    sourceUrl: "https://www.realestate.com.au/property/105-dora-st-hurstville-nsw-2220/",
    dataAvailable: true,
  },
  {
    id: "council-diap",
    category: "Council",
    type: "Council Decision",
    icon: <Users size={12} />,
    headline: "Council adopts Disability Inclusion Action Plan 2026–2030",
    detail:
      "Adopted at the 22 June 2026 Council Meeting. Sets out how Georges River Council will improve access and inclusion for people with disability across the LGA.",
    urgency: "low",
    date: "22/06/2026",
    source: "Georges River Council",
    sourceUrl: "https://www.georgesriver.nsw.gov.au/Council/Publications/Media/Georges-River-Council-adopts-Disability-Inclusion-",
    dataAvailable: true,
  },
  {
    id: "council-foreshore",
    category: "Council",
    type: "Planning",
    icon: <Building2 size={12} />,
    headline: "Foreshore Protection Plan approved — 'gated enclaves' concern raised",
    detail:
      "Georges River Council endorsed the FSPA at the 22 June 2026 meeting. Councillor Ben Wang was the lone dissenting vote. No DAs lodged near 105 Dora Street in the last 30 days.",
    urgency: "low",
    date: "22/06/2026",
    source: "Northern Beaches Review",
    sourceUrl: "https://www.northernbeachesreview.com.au/story/9298344/ben-wang-lone-councillor-warns-of-gated-enclaves-after-fspa-approval/",
    dataAvailable: true,
  },
  {
    id: "council-meeting",
    category: "Council",
    type: "Council Meeting",
    icon: <Users size={12} />,
    headline: "Next Council meeting — Monday 27 July 2026",
    detail:
      "Open to the public. Agendas published on the Council website before each meeting. Decisions affect planning, budget, and community services.",
    urgency: "low",
    date: "27/07/2026",
    source: "Georges River Council",
    sourceUrl: "https://www.georgesriver.nsw.gov.au/council/about-your-council/meetings-of-council",
    dataAvailable: true,
  },
  {
    id: "weather",
    category: "Environment",
    type: "Weather Warning",
    icon: <CloudRain size={12} />,
    headline: "No severe weather warnings for Sydney South",
    detail:
      "BOM reports no current severe weather warnings for NSW or Sydney South as of 25 June 2026. Mostly dry, crisp winter's day forecast.",
    urgency: "low",
    date: "25/06/2026",
    source: "Bureau of Meteorology",
    sourceUrl: "http://www.bom.gov.au/nsw/warnings/",
    dataAvailable: true,
  },
  {
    id: "bin",
    category: "Lifestyle",
    type: "Bin Day",
    icon: <Trash2 size={12} />,
    headline: "Next bin day: Tue 1 July — General Waste + Recycling",
    detail:
      "105 Dora Street is in Tuesday Zone 2 (Georges River Council 2026 map). Put out red-lid general waste + yellow-lid recycling. Following week (8 Jul): general waste + green-lid garden organics. Bins on kerb night before.",
    urgency: "medium",
    date: "01/07/2026",
    source: "Georges River Council — Tue Zone 2 Calendar",
    sourceUrl: "https://www.georgesriver.nsw.gov.au/StGeorge/media/Documents/Services/Waste%20and%20Recycling/WasteCalendars/Waste-Calendar-2026-Tue-Zone-2.pdf",
    dataAvailable: true,
  },
  {
    id: "community-art",
    category: "Lifestyle",
    type: "Community Event",
    icon: <Newspaper size={12} />,
    headline: "Applications open — 2027 Community Art Space Program",
    detail:
      "Georges River Council has opened applications for local artists and creative groups to exhibit in council-managed gallery spaces during 2027.",
    urgency: "low",
    date: "22/06/2026",
    source: "SGS News · Georges River Council",
    sourceUrl: "https://sgsnews.org/2026/06/21/applications-open-georges-river-council-2027-community-art-space-program/",
    dataAvailable: true,
  },
  {
    id: "da",
    category: "Lifestyle",
    type: "Development",
    icon: <FileText size={12} />,
    headline: "No DAs lodged near 105 Dora Street in last 30 days",
    detail:
      "Nothing found on the NSW Planning Portal or Georges River Council eTrack system. The recently approved FSPA does not directly affect this address.",
    urgency: "low",
    date: "25/06/2026",
    source: "NSW Planning Portal",
    sourceUrl: "https://www.planningportal.nsw.gov.au/map",
    dataAvailable: true,
  },
];

// ─── Urgency badge ────────────────────────────────────────────────────────────

const urgencyStyle: Record<Urgency, string> = {
  high: "badge-high",
  medium: "badge-medium",
  low: "badge-low",
};

const urgencyLabel: Record<Urgency, string> = {
  high: "HIGH",
  medium: "MED",
  low: "LOW",
};

// ─── Flat Alert Row ───────────────────────────────────────────────────────────

function AlertRow({ alert }: { alert: Alert }) {
  return (
    <div className="py-3.5 border-b border-border last:border-b-0 grid grid-cols-[1fr_auto] gap-4 items-start group">
      {/* Left: content */}
      <div className="min-w-0">
        {/* Meta row */}
        <div className="flex items-center gap-2 mb-1 flex-wrap">
          <span className="text-muted-foreground/60">{alert.icon}</span>
          <span className="font-mono-label text-muted-foreground/70 text-[10px] uppercase tracking-wider">
            {alert.type}
          </span>
        </div>
        {/* Headline */}
        <p className="text-sm font-medium text-foreground leading-snug mb-1">
          {alert.headline}
        </p>
        {/* Detail — always visible */}
        <p className="text-xs text-muted-foreground leading-relaxed">
          {alert.detail}
        </p>
      </div>

      {/* Right: date + source link */}
      <div className="shrink-0 text-right pt-0.5">
        <div className="font-mono-label text-muted-foreground/50 text-[10px] mb-1 whitespace-nowrap">
          {alert.date}
        </div>
        <a
          href={alert.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 font-mono-label text-[10px] text-muted-foreground hover:text-foreground transition-colors duration-150 whitespace-nowrap"
        >
          {alert.source.split(" · ")[0]} <ArrowUpRight size={9} />
        </a>
      </div>
    </div>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────

export default function Home() {
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated] = useState("25 Jun 2026, 12:47 PM");
  const [activeFilter, setActiveFilter] = useState<string>("All");

  const highAlerts = ALERTS.filter((a) => a.urgency === "high");
  const medAlerts = ALERTS.filter((a) => a.urgency === "medium");
  const lowAlerts = ALERTS.filter((a) => a.urgency === "low");

  const handleRefresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 1200);
  };

  // Filter alerts
  const filteredAlerts = ALERTS.filter((a) => {
    if (activeFilter === "All") return true;
    if (activeFilter === "Action Required") return a.urgency === "high";
    if (activeFilter === "Good to Know") return a.urgency === "medium";
    if (activeFilter === "All Clear") return a.urgency === "low";
    return true;
  });

  // Group filtered alerts by category in display order
  const groupedByCategory = CATEGORY_ORDER.map((cat) => ({
    category: cat,
    alerts: filteredAlerts.filter((a) => a.category === cat),
  })).filter((g) => g.alerts.length > 0);

  const filters = ["All", "Action Required", "Good to Know", "All Clear"];

  return (
    <div className="min-h-screen bg-white">
      {/* ── Top bar ── */}
      <div role="note" className="border-b border-border bg-muted px-4 py-3 text-center text-xs text-foreground">
        <strong>Historical frontend prototype.</strong> June 2026 sample data is not current or reverified.
        No live sources or lead collection are connected. Replay only animates the preview.
      </div>
      <header className="border-b border-border">
        <div className="container py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="text-xs font-bold tracking-[0.25em] text-foreground uppercase"
              style={{ fontFamily: "DM Sans, sans-serif" }}
            >
              Hot leads
            </a>
            <span className="text-border">|</span>
            <span
              className="text-xs font-bold tracking-[0.25em] text-foreground uppercase"
              style={{ fontFamily: "DM Sans, sans-serif" }}
            >
              BELeEF
            </span>
            <span className="text-border">|</span>
            <span className="font-mono-label text-muted-foreground">
              Neighbourhood Intelligence
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono-label text-muted-foreground hidden sm:block">
              Historical snapshot: {lastUpdated}
            </span>
            <button
              onClick={handleRefresh}
              className="flex items-center gap-1.5 font-mono-label text-foreground border border-border px-2.5 py-1.5 hover:bg-accent transition-colors duration-150"
              title="Preview animation only; no source data is fetched"
            >
              <RefreshCw size={11} className={refreshing ? "refreshing" : ""} />
              Replay preview
            </button>
          </div>
        </div>
      </header>

      {/* ── Address hero ── */}
      <div className="border-b border-border bg-foreground text-background">
        <div className="container py-8 sm:py-10">
          <div className="flex items-start gap-2 mb-2">
            <MapPin size={14} className="mt-1 opacity-60 shrink-0" />
            <span className="font-mono-label opacity-60">Your address</span>
          </div>
          <h1
            className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight uppercase leading-none"
            style={{ fontFamily: "DM Sans, sans-serif" }}
          >
            105 Dora Street
          </h1>
          <p className="mt-1 text-base sm:text-lg opacity-60 font-light">
            Hurstville NSW 2220 · Georges River Council · Tuesday Zone 2
          </p>

        </div>
      </div>

      {/* ── Main content ── */}
      <div className="container py-8">
        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-10">

          {/* ── Left sidebar ── */}
          <aside>
            <div className="sticky top-6 space-y-6">
              {/* Property meta */}
              <div>
                <p className="font-mono-label text-muted-foreground mb-3">
                  Property Details
                </p>
                <div className="space-y-0 text-sm">
                  {[
                    ["Type", "House"],
                    ["Beds / Baths", "5 / 5"],
                    ["Last sold", "Jan 2024"],
                    ["Sale price", "$1,570,000"],
                    ["Est. rent/wk", "$1,655"],
                    ["Value change", "+74.9%"],
                    ["Bin zone", "Tue Zone 2"],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between py-2 border-b border-border last:border-b-0">
                      <span className="text-muted-foreground">{label}</span>
                      <span className="font-medium">{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Data sources */}
              <div>
                <p className="font-mono-label text-muted-foreground mb-3">
                  Data Sources
                </p>
                <div className="space-y-1.5 text-xs text-muted-foreground">
                  {[
                    "Georges River Council",
                    "Ausgrid Outages",
                    "property.com.au",
                    "realestate.com.au",
                    "Live Traffic NSW",
                    "Bureau of Meteorology",
                    "NSW Planning Portal",
                    "Facebook Groups",
                  ].map((s) => (
                    <div key={s} className="flex items-center gap-1.5">
                      <CheckCircle2 size={10} className="text-foreground/40" />
                      <span>{s}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </aside>

          {/* ── Right: flat alert list ── */}
          <main>
            {/* Filter bar */}
            <div className="flex items-center gap-2 mb-6 flex-wrap">
              <span className="font-mono-label text-muted-foreground/60 text-[10px] uppercase tracking-wider">
                Filter
              </span>
              {filters.map((f) => (
                <button
                  key={f}
                  onClick={() => setActiveFilter(f)}
                  className={`font-mono-label text-[11px] px-3 py-1.5 border transition-colors duration-150 ${
                    activeFilter === f
                      ? "bg-foreground text-background border-foreground"
                      : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                  }`}
                >
                  {f}
                </button>
              ))}
              <span className="font-mono-label text-muted-foreground/40 text-[10px] ml-auto">
                {filteredAlerts.length} alerts
              </span>
            </div>

            {/* Category groups — flat rows within each */}
            <div className="space-y-8">
              {groupedByCategory.map(({ category, alerts }) => (
                <section key={category}>
                  {/* Category heading */}
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-muted-foreground/50">
                      {CATEGORY_ICONS[category]}
                    </span>
                    <span className="font-mono-label text-foreground text-xs uppercase tracking-wider">
                      {category}
                    </span>
                    <div className="flex-1 h-px bg-border ml-1"></div>
                    <span className="font-mono-label text-muted-foreground/40 text-[10px]">
                      {alerts.length}
                    </span>
                  </div>

                  {/* Alert rows */}
                  <div className="border border-border">
                    {alerts.map((alert) => (
                      <div key={alert.id} className="px-4">
                        <AlertRow alert={alert} />
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </main>
        </div>
      </div>

      {/* ── Footer ── */}
      <footer className="border-t border-border mt-12">
        <div className="container py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <span className="font-mono-label text-muted-foreground">
            BELeEF Neighbourhood Intelligence · 105 Dora St, Hurstville NSW 2220
          </span>
          <span className="font-mono-label text-muted-foreground">
            Historical snapshot {lastUpdated} · Not live data
          </span>
        </div>
      </footer>
    </div>
  );
}
