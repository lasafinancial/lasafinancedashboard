import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, BellRing, Loader2, RefreshCw } from "lucide-react";
import { getApiUrl } from "@/config/api";
import { useLiveData } from "@/hooks/useLiveData";
import { EtfStrengthSection } from "@/pages/EtfScreener";

type Alert = {
    id: string;
    dateKey: string;
    symbol: string;
    name: string | null;
    price: number;
    priceSource: "current" | "eod";
    eodDate: string | null;
    ema9: number | null;
    ema20: number | null;
    nearEma: string;
    distance9Pct: number | null;
    distance20Pct: number | null;
    weekEnding: string | null;
    createdAt: string | null;
};

const fmt = (n: number | null | undefined) =>
    n === null || n === undefined || isNaN(n)
        ? "—"
        : new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const pct = (n: number | null) => (n === null ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`);

const when = (iso: string | null) =>
    iso
        ? new Date(iso).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        })
        : "—";

// NIFTY bands on ML_ABOVE (the dashboard's Model line, Swing DATA sheet). Checked top-down.
const NIFTY_BANDS: { min: number; label: string; detail: string; tone: string }[] = [
    { min: 80, label: "Aggressive Long with reversal", detail: "Above 80", tone: "border-emerald-400/50 bg-emerald-500/15 text-emerald-300" },
    { min: 70, label: "Long", detail: "70 – 80", tone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
    { min: 60, label: "Cautious Long", detail: "60 – 70", tone: "border-lime-500/40 bg-lime-500/10 text-lime-300" },
    { min: 52.0001, label: "No Step", detail: "Above 52 and below 60", tone: "border-white/15 bg-white/5 text-white/80" },
    { min: -Infinity, label: "Nifty close to exhaustion – create short positions", detail: "52 or below", tone: "border-rose-500/40 bg-rose-500/10 text-rose-300" },
];
const niftyBand = (v: number) => NIFTY_BANDS.find((b) => v >= b.min)!;

/** NIFTY signal from the latest ML_ABOVE value */
function NiftySignal() {
    const { marketStrength } = useLiveData();
    const rows = (marketStrength || []).filter((r: any) => typeof r?.ml_higher === "number" && r.ml_higher > 0);
    const latest = rows[rows.length - 1];
    if (!latest) return null;
    const value: number = latest.ml_higher;
    const band = niftyBand(value);

    return (
        <section className="mt-10">
            <h2 className="text-xl font-bold tracking-tight text-white mb-1">NIFTY</h2>
            <p className="text-[13px] text-muted-foreground/60 mb-4">
                From ML_ABOVE (the Model line on the dashboard){latest.date ? ` · ${latest.date}` : ""}
                {latest.nifty50_close ? ` · NIFTY close ₹${fmt(latest.nifty50_close)}` : ""}
            </p>
            <div className={`rounded-xl border p-5 mb-4 ${band.tone}`}>
                <p className="text-[11px] font-bold uppercase tracking-widest opacity-70 mb-1">ML_ABOVE {value.toFixed(2)}</p>
                <p className="text-2xl font-black tracking-tight">{band.label}</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                {[...NIFTY_BANDS].reverse().map((b) => (
                    <div
                        key={b.label}
                        className={`rounded-lg border px-3 py-2 text-xs ${b === band ? b.tone + " font-bold" : "border-white/5 text-muted-foreground"}`}
                    >
                        <p className="font-mono text-[10px] opacity-70">{b.detail}</p>
                        <p>{b.label}</p>
                    </div>
                ))}
            </div>
        </section>
    );
}

// Gold/Silver ratio bands (gold price ÷ silver price)
const GSR_BANDS: { test: (v: number) => boolean; label: string; detail: string; tone: string }[] = [
    { test: (v) => v < 45, label: "Exit", detail: "Below 45", tone: "border-rose-500/40 bg-rose-500/10 text-rose-300" },
    { test: (v) => v >= 45 && v <= 80, label: "Hold", detail: "45 – 80", tone: "border-white/15 bg-white/5 text-white/80" },
    { test: (v) => v > 80, label: "Buy Silver BeES", detail: "Above 80", tone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
];

/** Gold/Silver ratio from /api/gold-silver-ratio (fetched from the internet once a day) */
function GoldSilverSignal() {
    const { data, isLoading, isError } = useQuery<{ ratio: number; gold: number; silver: number; priceTime: string | null; source: string; stale?: boolean }>({
        queryKey: ["gold-silver-ratio"],
        queryFn: async () => {
            const res = await fetch(getApiUrl("/api/gold-silver-ratio"));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        },
        staleTime: 60 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    return (
        <section className="mt-10">
            <h2 className="text-xl font-bold tracking-tight text-white mb-1">Gold / Silver Ratio</h2>
            {isLoading ? (
                <Loader2 className="w-6 h-6 text-primary animate-spin my-6" />
            ) : isError || !data ? (
                <p className="text-sm text-muted-foreground my-4">The Gold/Silver ratio couldn't be loaded. Please try again later.</p>
            ) : (
                (() => {
                    const band = GSR_BANDS.find((b) => b.test(data.ratio))!;
                    return (
                        <>
                            <p className="text-[13px] text-muted-foreground/60 mb-4">
                                Gold ${fmt(data.gold)} ÷ Silver ${fmt(data.silver)} per oz
                                {data.priceTime ? ` · prices as of ${when(data.priceTime)}` : ""} · {data.source}
                                {data.stale ? " · could not refresh today" : ""}
                            </p>
                            <div className={`rounded-xl border p-5 mb-4 ${band.tone}`}>
                                <p className="text-[11px] font-bold uppercase tracking-widest opacity-70 mb-1">Ratio {data.ratio.toFixed(2)}</p>
                                <p className="text-2xl font-black tracking-tight">{band.label}</p>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                                {GSR_BANDS.map((b) => (
                                    <div key={b.label} className={`rounded-lg border px-3 py-2 text-xs ${b === band ? b.tone + " font-bold" : "border-white/5 text-muted-foreground"}`}>
                                        <p className="font-mono text-[10px] opacity-70">{b.detail}</p>
                                        <p>{b.label}</p>
                                    </div>
                                ))}
                            </div>
                        </>
                    );
                })()
            )}
        </section>
    );
}

// Intraday: stocks more than this % above resistance in the 9:25 AM scan
const INTRADAY_TIME = "09:25";
const INTRADAY_ABOVE_PCT = 2;

/** Stocks trading more than 2% above resistance at 9:25 AM, from the Breakout Board's snapshot of that
 *  time (the intraday sheet's latest session). Fixed once 9:25 has passed, so it changes once a day. */
function Intraday925() {
    const { playbackSnapshots } = useLiveData();
    const snaps = (playbackSnapshots || []) as { time: string; stocks: any[] }[];
    const snap = snaps.find((x) => x.time === INTRADAY_TIME);
    const toNum = (v: unknown) => (typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[^0-9.-]/g, "")));
    const rows = (snap?.stocks || [])
        .map((st: any) => {
            const price = toNum(st.close);
            const res = toNum(st.resistance);
            return { symbol: String(st.symbol || ""), price, res, abovePct: res > 0 ? ((price - res) / res) * 100 : NaN, note: st.reasons || st.targetStr || "" };
        })
        .filter((r) => r.symbol && r.price > 0 && r.res > 0 && r.abovePct > INTRADAY_ABOVE_PCT)
        .sort((a, b) => b.abovePct - a.abovePct);

    return (
        <section className="mt-10">
            <h2 className="text-xl font-bold tracking-tight text-white mb-1">Intraday · 9:25 AM</h2>
            <p className="text-[13px] text-muted-foreground/60 mb-4">
                Stocks trading more than {INTRADAY_ABOVE_PCT}% above resistance at 9:25 AM (Breakout Board, latest session). Checked once a day.
            </p>
            {!snap ? (
                <p className="text-sm text-muted-foreground py-6">The 9:25 AM scan isn't available yet. It appears after 9:25 AM on a trading day.</p>
            ) : rows.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6">No stocks were more than {INTRADAY_ABOVE_PCT}% above resistance at 9:25 AM.</p>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0f172a]/50">
                    <table className="w-full text-sm min-w-[640px]">
                        <thead className="text-[11px] font-black text-white/60 uppercase tracking-widest">
                            <tr className="border-b border-white/10">
                                <th className="px-3 py-3 text-left">Symbol</th>
                                <th className="px-3 py-3 text-right">Price at 9:25</th>
                                <th className="px-3 py-3 text-right">Resistance</th>
                                <th className="px-3 py-3 text-right">Above Res.</th>
                                <th className="px-3 py-3 text-left">Note</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.symbol} className="border-b border-white/5 hover:bg-white/[0.03]">
                                    <td className="px-3 py-2.5 font-black text-white">{r.symbol}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-bold text-white">₹{fmt(r.price)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums text-rose-300">₹{fmt(r.res)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-bold text-emerald-300">+{r.abovePct.toFixed(2)}%</td>
                                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{r.note}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

type FnoDoubled = {
    id: string;
    price: number;
    priceSource: "live" | "eod";
    priceDate: string | null;
    low52: number;
    high52: number | null;
    multiple: number;
    fromHighPct: number | null;
};

/** F&O stocks at 2x or more of their 52-week low (/api/fno-doubled, read once a day) */
function FnoDoubledFromLow() {
    const { data, isLoading, isError } = useQuery<{ minMultiple: number; fnoCount: number; stocks: FnoDoubled[]; checkedAt: string }>({
        queryKey: ["fno-doubled"],
        queryFn: async () => {
            const res = await fetch(getApiUrl("/api/fno-doubled"));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        },
        staleTime: 60 * 60 * 1000,
        refetchOnWindowFocus: false,
    });
    const rows = data?.stocks ?? [];

    return (
        <section className="mt-10">
            <h2 className="text-xl font-bold tracking-tight text-white mb-1">F&amp;O · 2× from 52-Week Low</h2>
            <p className="text-[13px] text-muted-foreground/60 mb-4">
                F&amp;O stocks trading at {data?.minMultiple ?? 2}× or more of their 52-week low (up 100%+ from the low).
                {data ? ` ${rows.length} of ${data.fnoCount} F&O stocks · checked ${when(data.checkedAt)}` : ""} · Updated once a day.
            </p>
            {isLoading ? (
                <Loader2 className="w-6 h-6 text-primary animate-spin my-6" />
            ) : isError || !data ? (
                <p className="text-sm text-muted-foreground py-6">This list couldn't be loaded. Please try again later.</p>
            ) : rows.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6">No F&amp;O stock is at 2× its 52-week low right now.</p>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0f172a]/50">
                    <table className="w-full text-sm min-w-[700px]">
                        <thead className="text-[11px] font-black text-white/60 uppercase tracking-widest">
                            <tr className="border-b border-white/10">
                                <th className="px-3 py-3 text-left">Stock</th>
                                <th className="px-3 py-3 text-right">Price</th>
                                <th className="px-3 py-3 text-right">52W Low</th>
                                <th className="px-3 py-3 text-right">× from Low</th>
                                <th className="px-3 py-3 text-right">52W High</th>
                                <th className="px-3 py-3 text-right">From High</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id} className="border-b border-white/5 hover:bg-white/[0.03]">
                                    <td className="px-3 py-2.5">
                                        <div className="flex items-center gap-2">
                                            <span className="font-black text-white">{r.id}</span>
                                            <span className="px-1.5 py-0.5 rounded border border-sky-500/30 bg-sky-500/10 text-sky-300 text-[10px] font-bold tracking-wider">F&amp;O</span>
                                        </div>
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                        <span className="font-bold text-white">₹{fmt(r.price)}</span>
                                        <p className="text-[10px] text-muted-foreground">{r.priceSource === "live" ? "Live" : `EOD${r.priceDate ? ` · ${r.priceDate}` : ""}`}</p>
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums text-white/80">₹{fmt(r.low52)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                        <span className="font-black text-emerald-300">{r.multiple.toFixed(2)}×</span>
                                        <p className="text-[10px] text-muted-foreground">+{((r.multiple - 1) * 100).toFixed(0)}%</p>
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums text-white/80">₹{fmt(r.high52)}</td>
                                    <td className={`px-3 py-2.5 text-right tabular-nums ${(r.fromHighPct ?? -100) >= -5 ? "text-amber-300 font-bold" : "text-white/70"}`}>
                                        {r.fromHighPct === null ? "—" : `${r.fromHighPct.toFixed(1)}%`}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

/** Admin-only: F&O stocks from Accumulation Scan 2.0 trading near their weekly EMA 9 / EMA 20. */
export function AlertsScreener() {
    const { data, isLoading, isError } = useQuery<{ alerts: Alert[]; nearEmaPct: number; error?: string }>({
        queryKey: ["accumulation-alerts"],
        queryFn: async () => {
            const res = await fetch(getApiUrl("/api/accumulation-alerts"));
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
            return body;
        },
        staleTime: 10 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    const alerts = data?.alerts ?? [];
    const queryClient = useQueryClient();
    const [checking, setChecking] = useState(false);
    // Runs the check now, any day (the server allows it at most every 10 minutes)
    const checkNow = async () => {
        setChecking(true);
        try {
            const res = await fetch(getApiUrl("/api/accumulation-alerts?run=1"));
            if (res.ok) queryClient.setQueryData(["accumulation-alerts"], await res.json());
        } finally {
            setChecking(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#020617] text-foreground selection:bg-primary/30 font-sans">
            <div className="relative container mx-auto px-4 py-8">
                <div className="mb-6">
                    <h1 className="text-3xl font-bold tracking-tight text-white mb-2 flex items-center gap-3">
                        <BellRing className="w-7 h-7 text-rose-400" />
                        Alerts
                    </h1>
                    <p className="text-[15px] text-muted-foreground mb-1">
                        F&amp;O stocks from Accumulation Scan 2.0 whose current price is within {data?.nearEmaPct ?? 2}% of the
                        weekly EMA 9 or EMA 20.
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-[13px] text-muted-foreground/60">
                            Checked once per trading day after the close (3:45 PM IST). Newest first.
                        </p>
                        <button
                            onClick={checkNow}
                            disabled={checking || isError}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 text-xs font-bold text-white/80 hover:bg-white/10 disabled:opacity-50 transition-colors"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`} />
                            {checking ? "Checking…" : "Check now"}
                        </button>
                    </div>
                </div>

                {isLoading ? (
                    <div className="flex flex-col items-center justify-center py-24 gap-4 bg-[#0f172a]/50 border border-white/5 rounded-xl">
                        <Loader2 className="w-8 h-8 text-primary animate-spin" />
                    </div>
                ) : isError ? (
                    <div className="flex flex-col items-center justify-center py-24 text-center bg-[#0f172a]/50 border border-white/5 rounded-xl">
                        <AlertCircle className="w-12 h-12 text-muted-foreground/30 mb-3" />
                        <h3 className="text-sm font-black text-white mb-1 uppercase tracking-widest">Alerts unavailable</h3>
                        <p className="text-xs text-muted-foreground max-w-md">Alerts couldn't be loaded. Please try again later.</p>
                    </div>
                ) : alerts.length === 0 ? (
                    <div className="py-20 text-center bg-[#0f172a]/50 border border-white/5 rounded-xl text-sm text-muted-foreground">
                        No alerts yet. Use "Check now", or the next check runs after 3:45 PM IST on a trading day.
                    </div>
                ) : (
                    <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0f172a]/50">
                        <table className="w-full text-sm min-w-[860px]">
                            <thead className="text-[11px] font-black text-white/60 uppercase tracking-widest">
                                <tr className="border-b border-white/10">
                                    <th className="px-3 py-3 text-left">Date &amp; Time (IST)</th>
                                    <th className="px-3 py-3 text-left">Stock</th>
                                    <th className="px-3 py-3 text-left">Near</th>
                                    <th className="px-3 py-3 text-right">Price</th>
                                    <th className="px-3 py-3 text-right">EMA 9 (W)</th>
                                    <th className="px-3 py-3 text-right">EMA 20 (W)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {alerts.map((a) => (
                                    <tr key={a.id} className="border-b border-white/5 hover:bg-white/[0.03]">
                                        <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-white/80">{when(a.createdAt)}</td>
                                        <td className="px-3 py-2.5">
                                            <div className="flex items-center gap-2">
                                                <span className="font-black text-white">{a.symbol}</span>
                                                <span className="px-1.5 py-0.5 rounded border border-sky-500/30 bg-sky-500/10 text-sky-300 text-[10px] font-bold tracking-wider">F&amp;O</span>
                                            </div>
                                            {a.name && <p className="text-[11px] text-muted-foreground">{a.name}</p>}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <span className="text-xs font-bold text-amber-300">{a.nearEma}</span>
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">
                                            <span className="font-bold text-white">₹{fmt(a.price)}</span>
                                            <p className="text-[10px] text-muted-foreground">
                                                {a.priceSource === "current" ? "Day's close" : `EOD close${a.eodDate ? ` · ${a.eodDate}` : ""}`}
                                            </p>
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">
                                            ₹{fmt(a.ema9)}
                                            <p className={`text-[10px] ${a.nearEma.includes("EMA 9") ? "text-amber-300 font-bold" : "text-muted-foreground"}`}>{pct(a.distance9Pct)}</p>
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">
                                            ₹{fmt(a.ema20)}
                                            <p className={`text-[10px] ${a.nearEma.includes("EMA 20") ? "text-amber-300 font-bold" : "text-muted-foreground"}`}>{pct(a.distance20Pct)}</p>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                <NiftySignal />
                <GoldSilverSignal />
                <EtfStrengthSection />
                <Intraday925 />
                <FnoDoubledFromLow />

                <p className="mt-8 pt-6 border-t border-white/5 text-[11px] text-muted-foreground/60 leading-relaxed max-w-5xl">
                    Alerts are generated algorithmically for internal review and are not a recommendation to buy, sell or hold any security.
                </p>
            </div>
        </div>
    );
}

export default AlertsScreener;
