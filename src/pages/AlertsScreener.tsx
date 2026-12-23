import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, AlertCircle, BellRing, Briefcase, CalendarDays, Coins, Crosshair, Layers, Loader2, RefreshCw, TrendingUp, Zap } from "lucide-react";
import { AlertSection } from "@/components/alerts/AlertSection";
import { FnoRanking } from "@/components/alerts/FnoRanking";
import { WeeklyScreenerSection } from "@/pages/WeeklyScreener";
import { IntradayBreakdownAlert } from "@/components/alerts/IntradayBreakdownAlert";
import { ChartHint, StockChartRow, useChartToggle } from "@/components/alerts/StockChartRow";
import { NoMatch, useStockSearch } from "@/components/alerts/StockSearch";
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
        <AlertSection id="nifty" title="NIFTY" icon={TrendingUp} badge={band.label} summary={`ML_ABOVE ${value.toFixed(2)}${latest.date ? ` · ${latest.date}` : ""}`}>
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
        </AlertSection>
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
        <AlertSection id="gold-silver" title="Gold / Silver Ratio" icon={Coins} badge={data ? `${data.ratio.toFixed(2)} · ${GSR_BANDS.find((b) => b.test(data.ratio))!.label}` : undefined} summary="Gold ÷ Silver price · fetched once a day">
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
        </AlertSection>
    );
}

// Intraday: stocks more than this % above resistance in the 9:25 AM scan
const INTRADAY_TIME = "09:25";
const INTRADAY_ABOVE_PCT = 2;

/** Stocks trading more than 2% above resistance at 9:25 AM, from the Breakout Board's snapshot of that
 *  time (the intraday sheet's latest session). Re-read every 5 minutes from 9:25 to 9:40 AM IST while the sheet fills in. */
function Intraday925() {
    const chart = useChartToggle();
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
    const search = useStockSearch();
    const found = rows.filter((r) => search.match(r.symbol));

    return (
        <AlertSection id="intraday-925" title="Intraday Breakout 9:25 AM" icon={Zap} badge={snap ? rows.length : undefined} summary={`More than ${INTRADAY_ABOVE_PCT}% above resistance at 9:25 AM · refreshed every 5 min from 9:25 to 9:35 AM IST`}>
            <p className="text-[13px] text-muted-foreground/60 mb-4">
                Stocks trading more than {INTRADAY_ABOVE_PCT}% above resistance at 9:25 AM (Breakout Board, latest session). Refreshed every 5 minutes from 9:25 to 9:35 AM IST.
            </p>
            {!snap ? (
                <p className="text-sm text-muted-foreground py-6">The 9:25 AM scan isn't available yet. It appears after 9:25 AM on a trading day.</p>
            ) : rows.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6">No stocks were more than {INTRADAY_ABOVE_PCT}% above resistance at 9:25 AM.</p>
            ) : (
                <>
                    {search.box}
                    {found.length === 0 ? (
                        <NoMatch q={search.q} />
                    ) : (
                <div className="overflow-auto max-h-[70vh] rounded-xl border border-white/10 bg-[#0f172a]/50">
                    <table className="w-full text-sm min-w-[640px]">
                        <thead className="sticky top-0 z-10 bg-[#0f172a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)] text-[11px] font-black text-white/60 uppercase tracking-widest">
                            <tr>
                                <th className="px-3 py-3 text-left">Symbol</th>
                                <th className="px-3 py-3 text-right">Price at 9:25</th>
                                <th className="px-3 py-3 text-right">Resistance</th>
                                <th className="px-3 py-3 text-right">Above Res.</th>
                                <th className="px-3 py-3 text-left">Note</th>
                            </tr>
                        </thead>
                        <tbody>
                            {found.map((r) => (
                                <Fragment key={r.symbol}>
                                <tr onClick={() => chart.toggle(r.symbol)} className="group cursor-pointer border-b border-white/5 hover:bg-white/[0.03]">
                                    <td className="px-3 py-2.5 font-black text-white">
                                        <span className="inline-flex items-center gap-2">{r.symbol}<ChartHint open={chart.open === r.symbol} /></span>
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-bold text-white">₹{fmt(r.price)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums text-rose-300">₹{fmt(r.res)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-bold text-emerald-300">+{r.abovePct.toFixed(2)}%</td>
                                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{r.note}</td>
                                </tr>
                                {chart.open === r.symbol && <StockChartRow symbol={r.symbol} colSpan={5} />}
                            </Fragment>
                            ))}
                        </tbody>
                    </table>
                </div>
                    )}
                </>
            )}
        </AlertSection>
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

/** F&O stocks at 2x or more of their 52-week low (/api/fno-doubled, price re-read every 15 min in market hours) */
function FnoDoubledFromLow() {
    const chart = useChartToggle();
    const { data, isLoading, isError } = useQuery<{ minMultiple: number; fnoCount: number; stocks: FnoDoubled[]; checkedAt: string }>({
        queryKey: ["fno-doubled"],
        queryFn: async () => {
            const res = await fetch(getApiUrl("/api/fno-doubled"));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        },
        staleTime: 15 * 60 * 1000,
        refetchInterval: 15 * 60 * 1000,
        refetchOnWindowFocus: false,
    });
    const rows = data?.stocks ?? [];
    const search = useStockSearch();
    const found = rows.filter((r) => search.match(r.id));

    return (
        <AlertSection id="fno-2x" title="F&O · 2× from 52-Week Low" icon={Activity} badge={data ? rows.length : undefined} summary="F&O stocks up 100%+ from their 52-week low · price every 15 min in market hours">
            <p className="text-[13px] text-muted-foreground/60 mb-4">
                F&amp;O stocks trading at {data?.minMultiple ?? 2}× or more of their 52-week low (up 100%+ from the low).
                {data ? ` ${rows.length} of ${data.fnoCount} F&O stocks · checked ${when(data.checkedAt)}` : ""} · Price refreshed every 15 minutes in market hours.
            </p>
            {isLoading ? (
                <Loader2 className="w-6 h-6 text-primary animate-spin my-6" />
            ) : isError || !data ? (
                <p className="text-sm text-muted-foreground py-6">This list couldn't be loaded. Please try again later.</p>
            ) : rows.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6">No F&amp;O stock is at 2× its 52-week low right now.</p>
            ) : (
                <>
                    {search.box}
                    {found.length === 0 ? (
                        <NoMatch q={search.q} />
                    ) : (
                <div className="overflow-auto max-h-[70vh] rounded-xl border border-white/10 bg-[#0f172a]/50">
                    <table className="w-full text-sm min-w-[700px]">
                        <thead className="sticky top-0 z-10 bg-[#0f172a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)] text-[11px] font-black text-white/60 uppercase tracking-widest">
                            <tr>
                                <th className="px-3 py-3 text-left">Stock</th>
                                <th className="px-3 py-3 text-right whitespace-nowrap">Current Price</th>
                                <th className="px-3 py-3 text-right">52W Low</th>
                                <th className="px-3 py-3 text-right">× from Low</th>
                                <th className="px-3 py-3 text-right">52W High</th>
                                <th className="px-3 py-3 text-right">From High</th>
                            </tr>
                        </thead>
                        <tbody>
                            {found.map((r) => (
                                <Fragment key={r.id}>
                                <tr onClick={() => chart.toggle(r.id)} className="group cursor-pointer border-b border-white/5 hover:bg-white/[0.03]">
                                    <td className="px-3 py-2.5">
                                        <div className="flex items-center gap-2">
                                            <span className="font-black text-white">{r.id}</span>
                                            <ChartHint open={chart.open === r.id} />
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
                                {chart.open === r.id && <StockChartRow symbol={r.id} colSpan={6} />}
                            </Fragment>
                            ))}
                        </tbody>
                    </table>
                </div>
                    )}
                </>
            )}
        </AlertSection>
    );
}

type OpenTrade = { id: string; date: string; buyPrice: number | null; currentPrice: number | null; targetPrice: number | null; gainPct: number | null };

function OpenTradesTable({ title, trades, q }: { title: string; trades: OpenTrade[]; q: string }) {
    const chart = useChartToggle();
    const avg = trades.filter((t) => t.gainPct !== null);
    const avgPct = avg.length ? avg.reduce((a, t) => a + (t.gainPct as number), 0) / avg.length : null;
    return (
        <div className="mb-6">
            <div className="flex items-baseline gap-3 mb-2">
                <h3 className="text-sm font-black uppercase tracking-widest text-white/80">{title}</h3>
                <span className="text-xs text-muted-foreground">
                    {trades.length} open
                    {avgPct !== null && (
                        <>
                            {" · average "}
                            <span className={avgPct >= 0 ? "text-emerald-300 font-bold" : "text-rose-300 font-bold"}>
                                {avgPct >= 0 ? "+" : ""}{avgPct.toFixed(2)}%
                            </span>
                        </>
                    )}
                </span>
            </div>
            {trades.length === 0 ? (
                q ? <NoMatch q={q} /> : <p className="text-sm text-muted-foreground py-3">No open trades.</p>
            ) : (
                <div className="overflow-auto max-h-[70vh] rounded-xl border border-white/10 bg-[#0f172a]/50">
                    <table className="w-full text-sm min-w-[640px]">
                        <thead className="sticky top-0 z-10 bg-[#0f172a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)] text-[11px] font-black text-white/60 uppercase tracking-widest">
                            <tr>
                                <th className="px-3 py-3 text-left">Gain / Loss</th>
                                <th className="px-3 py-3 text-left">Stock</th>
                                <th className="px-3 py-3 text-left">Initiated</th>
                                <th className="px-3 py-3 text-right">Buy</th>
                                <th className="px-3 py-3 text-right whitespace-nowrap">Current Price</th>
                                <th className="px-3 py-3 text-right">Target</th>
                            </tr>
                        </thead>
                        <tbody>
                            {trades.map((t) => (
                                <Fragment key={`${t.id}-${t.date}`}>
                                <tr onClick={() => chart.toggle(`${t.id}-${t.date}`)} className="group cursor-pointer border-b border-white/5 hover:bg-white/[0.03]">
                                    <td className={`px-3 py-2.5 text-left tabular-nums font-black ${
                                        t.gainPct === null ? "text-white/40" : t.gainPct >= 0 ? "text-emerald-300" : "text-rose-300"
                                    }`}>
                                        {t.gainPct === null ? "—" : `${t.gainPct >= 0 ? "+" : ""}${t.gainPct.toFixed(2)}%`}
                                    </td>
                                    <td className="px-3 py-2.5 font-black text-white">
                                        <span className="inline-flex items-center gap-2">{t.id}<ChartHint open={chart.open === `${t.id}-${t.date}`} /></span>
                                    </td>
                                    <td className="px-3 py-2.5 text-white/70 whitespace-nowrap">{t.date || "—"}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums text-white/80">₹{fmt(t.buyPrice)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-bold text-white">₹{fmt(t.currentPrice)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums text-white/70">₹{fmt(t.targetPrice)}</td>
                                </tr>
                                {chart.open === `${t.id}-${t.date}` && <StockChartRow symbol={t.id} colSpan={6} />}
                            </Fragment>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

/** Open Short Term and Positional trades with their gain/loss (/api/open-trades, read once a day) */
/** Open Short Term and Positional trades: the same data the Short Term Trades and Positional Trades
 *  pages show (their "Open" tab), so the numbers always match those pages. */
function OpenTrades() {
    const { exitTargetScreener, weeklyRecommendation, isLoading } = useLiveData();
    const num = (v: unknown) => {
        const n = parseFloat(String(v ?? "").replace(/,/g, "").replace(/%/g, "").trim());
        return Number.isFinite(n) ? n : null;
    };
    // Same OPEN test as the two screeners' "Open" tab
    const toOpen = (list: any[] | undefined, dateKey: "date" | "entryDate"): OpenTrade[] =>
        (list || [])
            .filter((x) => String(x.status || "").trim().toUpperCase() === "OPEN")
            .map((x) => {
                const buyPrice = num(x.buyPrice);
                const currentPrice = num(x.currentPrice);
                return {
                id: String(x.id || ""),
                date: String(x[dateKey] || x.date || ""),
                buyPrice,
                currentPrice,
                targetPrice: num(x.targetPrice),
                // (Current Price - Buy) / Buy, so it matches the two columns shown; the sheet's profit
                // column (often blank) only when a price is missing
                gainPct: buyPrice && currentPrice ? ((currentPrice - buyPrice) / buyPrice) * 100 : num(x.profit),
                };
            })
            .sort((a, b) => (b.gainPct ?? -Infinity) - (a.gainPct ?? -Infinity));
    const shortTerm = toOpen(exitTargetScreener, "date");
    const positional = toOpen(weeklyRecommendation, "entryDate");
    const ready = !isLoading || shortTerm.length > 0 || positional.length > 0;
    const search = useStockSearch();

    return (
        <AlertSection
            id="open-trades"
            title="Open Trades"
            icon={Briefcase}
            badge={ready ? `${shortTerm.length} short term · ${positional.length} positional` : undefined}
            summary="Same as the Short Term and Positional Trades pages' Open tab"
        >
            {!ready ? (
                <Loader2 className="w-6 h-6 text-primary animate-spin my-6" />
            ) : (
                <>
                    {search.box}
                    <OpenTradesTable title="Short Term Trades" trades={shortTerm.filter((t) => search.match(t.id))} q={search.q} />
                    <OpenTradesTable title="Positional Trades" trades={positional.filter((t) => search.match(t.id))} q={search.q} />
                </>
            )}
        </AlertSection>
    );
}

type PossibleTrades = {
    tab: string;
    columns: { col: string; label: string }[];
    dateColumn: string | null;
    nearEmaPct: number;
    days: number;
    rows: { cells: string[]; symbol: string; currentPrice: number | null; priceSource: "live" | "eod" | null; ema9: number | null; ema20: number | null; d9: number | null; d20: number | null; near9: boolean; near20: boolean; near: boolean }[];
    checkedAt: string;
};

/** Possible positional trades from the backtest trades tab (last 30 days), with current price vs the latest weekly EMAs */
function PossibleTrades() {
    const chart = useChartToggle();
    const { data, isLoading, isError } = useQuery<PossibleTrades>({
        queryKey: ["possible-trades"],
        queryFn: async () => {
            const res = await fetch(getApiUrl("/api/possible-trades"));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        },
        staleTime: 15 * 60 * 1000,
        refetchInterval: 15 * 60 * 1000,
        refetchOnWindowFocus: false,
    });
    // Rows near a weekly EMA first (closest first), then the rest in the server's newest-first order
    const rows = useMemo(() => {
        const all = data?.rows ?? [];
        const closest = (r: PossibleTrades["rows"][number]) => Math.min(Math.abs(r.d9 ?? 999), Math.abs(r.d20 ?? 999));
        return [...all.filter((r) => r.near).sort((x, y) => closest(x) - closest(y)), ...all.filter((r) => !r.near)];
    }, [data]);
    const near = rows.filter((r) => r.near).length;
    const search = useStockSearch();
    const found = rows.filter((r) => search.match(r.symbol, r.cells[1]));
    // Sheet columns to show (Entry Date, Entry Close and Entry RSI hidden); Current goes right after the symbol
    const HIDDEN = ["ENTRYDATE", "ENTRYCLOSE", "ENTRYRSI"];
    const shown = (data?.columns ?? [])
        .map((c, j) => ({ ...c, j }))
        .filter((c) => !HIDDEN.includes(c.label.toUpperCase().replace(/[^A-Z]/g, "")));
    const lead = shown.slice(0, 2);
    const rest = shown.slice(2);

    return (
        <AlertSection
            id="possible-trades"
            title="Possible Positional Trades"
            icon={Crosshair}
            badge={data ? `${rows.length}${near ? ` · ${near} near EMA` : ""}` : undefined}
            summary={data ? `${data.tab} · last ${data.days} days · green when within ${data.nearEmaPct}% of the latest weekly EMA 9 / EMA 20 · price every 15 min in market hours` : "Backtest trades · last 30 days · price every 15 min in market hours"}
        >
            {isLoading ? (
                <Loader2 className="w-6 h-6 text-primary animate-spin my-6" />
            ) : isError || !data ? (
                <p className="text-sm text-muted-foreground py-6">Possible trades couldn't be loaded. Please try again later.</p>
            ) : rows.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6">No trades in the last {data.days} days.</p>
            ) : (
                <>
                    {search.box}
                    {found.length === 0 ? (
                        <NoMatch q={search.q} />
                    ) : (
                <div className="overflow-auto max-h-[70vh] rounded-xl border border-white/10 bg-[#0f172a]/50">
                    <table className="w-full text-sm min-w-[720px]">
                        <thead className="sticky top-0 z-10 bg-[#0f172a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)] text-[11px] font-black text-white/60 uppercase tracking-widest">
                            <tr>
                                {lead.map((c) => (
                                    <th key={c.col} className="px-3 py-3 text-left whitespace-nowrap">
                                        {c.label}
                                    </th>
                                ))}
                                <th className="px-3 py-3 text-left whitespace-nowrap">Current Price</th>
                                {rest.map((c) => (
                                    <th key={c.col} className="px-3 py-3 text-left whitespace-nowrap">
                                        {c.label}
                                    </th>
                                ))}
                                <th className="px-3 py-3 text-right whitespace-nowrap text-emerald-300">EMA 9 (W)</th>
                                <th className="px-3 py-3 text-right whitespace-nowrap text-emerald-300">EMA 20 (W)</th>
                            </tr>
                        </thead>
                        <tbody>
                            {found.map((r, i) => (
                                <Fragment key={`${r.symbol}-${i}`}>
                                <tr
                                    onClick={() => chart.toggle(`${r.symbol}-${i}`)}
                                    className={`group cursor-pointer border-b border-white/5 ${r.near ? "bg-emerald-500/25 hover:bg-emerald-500/30" : "hover:bg-white/[0.03]"}`}
                                >
                                    {[...lead, null, ...rest].map((c) => {
                                        if (!c)
                                            return (
                                                <td key="current" className="px-3 py-2.5 tabular-nums">
                                                    {r.currentPrice ? (
                                                        <>
                                                            <span className="font-bold text-white">₹{fmt(r.currentPrice)}</span>
                                                            <p className="text-[10px] text-muted-foreground">{r.priceSource === "live" ? "Live" : "EOD"}</p>
                                                        </>
                                                    ) : (
                                                        <span className="text-white/30">—</span>
                                                    )}
                                                </td>
                                            );
                                        const v = r.cells[c.j];
                                        return (
                                            <td key={c.col} className={`px-3 py-2.5 whitespace-nowrap ${c.j === 1 ? "font-black text-white" : "text-white/80"}`}>
                                                {c.j === 1 ? (
                                                    <span className="inline-flex items-center gap-2">{v || "—"}<ChartHint open={chart.open === `${r.symbol}-${i}`} /></span>
                                                ) : (
                                                    v || "—"
                                                )}
                                            </td>
                                        );
                                    })}
                                    {([[r.ema9, r.d9, r.near9], [r.ema20, r.d20, r.near20]] as const).map(([ema, d, isNear], k) => (
                                        <td key={k} className="px-3 py-2.5 text-right tabular-nums">
                                            {ema === null ? (
                                                <span className="text-white/30">—</span>
                                            ) : (
                                                <span className={isNear ? "font-black text-emerald-300" : "text-white/80"}>₹{fmt(ema)}</span>
                                            )}
                                            {d !== null && (
                                                <p className={`text-[10px] ${isNear ? "font-bold text-emerald-300" : "text-muted-foreground"}`}>{`${d >= 0 ? "+" : ""}${d.toFixed(2)}%`}</p>
                                            )}
                                        </td>
                                    ))}
                                </tr>
                                {chart.open === `${r.symbol}-${i}` && <StockChartRow symbol={r.symbol} colSpan={shown.length + 3} />}
                            </Fragment>
                            ))}
                        </tbody>
                    </table>
                </div>
                    )}
                </>
            )}
        </AlertSection>
    );
}

type DailyTrade = {
    date: string;
    id: string;
    close: number | null;
    currentPrice: number | null;
    priceSource: "live" | "eod" | null;
    ema9: number | null;
    ema20: number | null;
    d9: number | null;
    d20: number | null;
    near9: boolean;
    near20: boolean;
    near: boolean;
};

/** Possible daily trades: last 15 days of the sheet tab, with daily EMA 9 / EMA 20 from the EOD sheet
 *  (columns CB / CC). Rows near either EMA come first, in green. */
function PossibleDailyTrades() {
    const chart = useChartToggle();
    const { data, isLoading, isError } = useQuery<{ tab: string; days: number; nearEmaPct: number; rows: DailyTrade[]; checkedAt: string }>({
        queryKey: ["possible-daily-trades"],
        queryFn: async () => {
            const res = await fetch(getApiUrl("/api/possible-daily-trades"));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        },
        staleTime: 15 * 60 * 1000,
        refetchInterval: 15 * 60 * 1000,
        refetchOnWindowFocus: false,
    });
    const rows = data?.rows ?? [];
    const nearCount = rows.filter((r) => r.near).length;
    const search = useStockSearch();
    const found = rows.filter((r) => search.match(r.id));
    const nearPct = data?.nearEmaPct ?? 2;

    return (
        <AlertSection
            id="possible-daily"
            title="Possible Daily Trades"
            icon={CalendarDays}
            badge={data ? `${rows.length}${nearCount ? ` · ${nearCount} near EMA` : ""}` : undefined}
            summary={`${data?.tab ? `${data.tab} · ` : ""}last ${data?.days ?? 15} days · green when within ${nearPct}% of daily EMA 9 / EMA 20 · price every 15 min in market hours`}
        >
            {isLoading ? (
                <Loader2 className="w-6 h-6 text-primary animate-spin my-6" />
            ) : isError || !data ? (
                <p className="text-sm text-muted-foreground py-6">Possible daily trades couldn't be loaded. Please try again later.</p>
            ) : rows.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6">No stocks in the last {data.days} days.</p>
            ) : (
                <>
                    {search.box}
                    {found.length === 0 ? (
                        <NoMatch q={search.q} />
                    ) : (
                <div className="overflow-auto max-h-[70vh] rounded-xl border border-white/10 bg-[#0f172a]/50">
                    <table className="w-full text-sm min-w-[640px]">
                        <thead className="sticky top-0 z-10 bg-[#0f172a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)] text-[11px] font-black text-white/60 uppercase tracking-widest">
                            <tr>
                                <th className="px-3 py-3 text-left">Date</th>
                                <th className="px-3 py-3 text-left">ID</th>
                                <th className="px-3 py-3 text-right whitespace-nowrap">Current Price</th>
                                <th className="px-3 py-3 text-right">EMA 9 (D)</th>
                                <th className="px-3 py-3 text-right">EMA 20 (D)</th>
                            </tr>
                        </thead>
                        <tbody>
                            {found.map((r, i) => (
                                <Fragment key={`${r.id}-${r.date}-${i}`}>
                                <tr
                                    onClick={() => chart.toggle(`${r.id}-${r.date}-${i}`)}
                                    className={`group cursor-pointer border-b border-white/5 ${r.near ? "bg-emerald-500/25 hover:bg-emerald-500/30" : "hover:bg-white/[0.03]"}`}
                                >
                                    <td className="px-3 py-2.5 whitespace-nowrap text-white/80">{r.date || "—"}</td>
                                    <td className="px-3 py-2.5 font-black text-white">
                                        <span className="inline-flex items-center gap-2">{r.id}<ChartHint open={chart.open === `${r.id}-${r.date}-${i}`} /></span>
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                        {r.currentPrice ? (
                                            <>
                                                <span className="font-bold text-white">₹{fmt(r.currentPrice)}</span>
                                                <p className="text-[10px] text-muted-foreground">{r.priceSource === "live" ? "Live" : "EOD"}</p>
                                            </>
                                        ) : (
                                            <span className="text-white/30">—</span>
                                        )}
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                        <span className={r.near9 ? "font-black text-emerald-300" : "text-white/80"}>₹{fmt(r.ema9)}</span>
                                        <p className={`text-[10px] ${r.near9 ? "text-emerald-300 font-bold" : "text-muted-foreground"}`}>{pct(r.d9)}</p>
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                        <span className={r.near20 ? "font-black text-emerald-300" : "text-white/80"}>₹{fmt(r.ema20)}</span>
                                        <p className={`text-[10px] ${r.near20 ? "text-emerald-300 font-bold" : "text-muted-foreground"}`}>{pct(r.d20)}</p>
                                    </td>
                                </tr>
                                {chart.open === `${r.id}-${r.date}-${i}` && <StockChartRow symbol={r.id} colSpan={5} />}
                            </Fragment>
                            ))}
                        </tbody>
                    </table>
                </div>
                    )}
                </>
            )}
        </AlertSection>
    );
}

const SECTION_LINKS = [
    { id: "fno-ema", label: "F&O near EMA" },
    { id: "fno-ranking", label: "F&O Ranking" },
    { id: "weekly-screener", label: "Weekly Screener" },
    { id: "nifty", label: "NIFTY" },
    { id: "gold-silver", label: "Gold / Silver" },
    { id: "etf-strength", label: "ETF Strength" },
    { id: "intraday-925", label: "Intraday Breakout 9:25" },
    { id: "intraday-breakdown", label: "Intraday Breakdown" },
    { id: "fno-2x", label: "F&O 2× from Low" },
    { id: "open-trades", label: "Open Trades" },
    { id: "possible-trades", label: "Possible Trades" },
    { id: "possible-daily", label: "Possible Daily Trades" },
];

/** The section links, pinned just under the site's top menu while scrolling.
 *  A click scrolls so the section starts right below the pinned bar. */
function SectionNav() {
    const ref = useRef<HTMLDivElement>(null);
    const [top, setTop] = useState(0);

    // The site menu is sticky and its height changes with the screen width, so measure it
    useEffect(() => {
        const menu = document.querySelector("nav.sticky") as HTMLElement | null;
        if (!menu) return;
        const update = () => setTop(menu.getBoundingClientRect().height);
        update();
        const ro = new ResizeObserver(update);
        ro.observe(menu);
        return () => ro.disconnect();
    }, []);

    const go = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
        const target = document.getElementById(id);
        if (!target) return;
        e.preventDefault();
        const offset = top + (ref.current?.offsetHeight ?? 0) + 12;
        window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - offset, behavior: "smooth" });
        history.replaceState(null, "", `#${id}`);
    };

    return (
        <div ref={ref} style={{ top }} className="sticky z-40 -mx-4 px-4 py-2.5 mb-4 bg-[#020617]/90 backdrop-blur-md border-b border-white/5">
            <nav className="flex flex-wrap gap-2">
                {SECTION_LINKS.map((l) => (
                    <a
                        key={l.id}
                        href={`#${l.id}`}
                        onClick={(e) => go(e, l.id)}
                        className="px-3 py-1.5 rounded-full border border-white/10 bg-white/[0.03] text-xs font-semibold text-white/70 hover:border-primary/40 hover:text-primary transition-colors"
                    >
                        {l.label}
                    </a>
                ))}
            </nav>
        </div>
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
    const search = useStockSearch();
    const found = alerts.filter((a) => search.match(a.symbol, a.name));
    const chart = useChartToggle();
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
                <div className="mb-2">
                    <h1 className="text-3xl font-bold tracking-tight text-white mb-2 flex items-center gap-3">
                        <BellRing className="w-7 h-7 text-rose-400" />
                        Alerts
                    </h1>
                    <p className="text-[15px] text-muted-foreground">Admin signals, each refreshed once a day. Click a section's title to collapse or expand it.</p>
                </div>

                <SectionNav />

                <div className="space-y-4">
                <AlertSection
                    id="fno-ema"
                    title="F&O near Weekly EMA"
                    icon={BellRing}
                    badge={data ? alerts.length : undefined}
                    summary={`F&O stocks from Accumulation Scan 2.0 within ${data?.nearEmaPct ?? 2}% of weekly EMA 9 / EMA 20 · green when EMA 9 is above EMA 20 · checked after 3:45 PM IST on trading days`}
                    actions={
                        <button
                            onClick={checkNow}
                            disabled={checking || isError}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 text-xs font-bold text-white/80 hover:bg-white/10 disabled:opacity-50 transition-colors"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`} />
                            <span className="hidden sm:inline">{checking ? "Checking…" : "Check now"}</span>
                        </button>
                    }
                >
                    {isLoading ? (
                        <div className="flex flex-col items-center justify-center py-10 gap-4">
                            <Loader2 className="w-8 h-8 text-primary animate-spin" />
                        </div>
                    ) : isError ? (
                        <div className="flex flex-col items-center justify-center py-10 text-center">
                            <AlertCircle className="w-12 h-12 text-muted-foreground/30 mb-3" />
                            <h3 className="text-sm font-black text-white mb-1 uppercase tracking-widest">Alerts unavailable</h3>
                            <p className="text-xs text-muted-foreground max-w-md">Alerts couldn't be loaded. Please try again later.</p>
                        </div>
                    ) : alerts.length === 0 ? (
                        <div className="py-8 text-center text-sm text-muted-foreground">
                            No alerts yet. Use "Check now", or the next check runs after 3:45 PM IST on a trading day.
                        </div>
                    ) : (
                        <>
                            {search.box}
                            {found.length === 0 ? (
                                <NoMatch q={search.q} />
                            ) : (
                        <div className="overflow-auto max-h-[70vh] rounded-xl border border-white/10 bg-[#0f172a]/50">
                            <table className="w-full text-sm min-w-[860px]">
                                <thead className="sticky top-0 z-10 bg-[#0f172a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)] text-[11px] font-black text-white/60 uppercase tracking-widest">
                                    <tr>
                                        <th className="px-3 py-3 text-left">Date &amp; Time (IST)</th>
                                        <th className="px-3 py-3 text-left">Stock</th>
                                        <th className="px-3 py-3 text-left">Near</th>
                                        <th className="px-3 py-3 text-right whitespace-nowrap">Current Price</th>
                                        <th className="px-3 py-3 text-right">EMA 9 (W)</th>
                                        <th className="px-3 py-3 text-right">EMA 20 (W)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {found.map((a) => (
                                        <Fragment key={a.id}>
                                        <tr
                                            onClick={() => chart.toggle(a.id)}
                                            className={`group cursor-pointer border-b border-white/5 ${
                                                a.ema9 != null && a.ema20 != null && a.ema9 > a.ema20
                                                    ? "bg-emerald-500/25 hover:bg-emerald-500/30"
                                                    : "hover:bg-white/[0.03]"
                                            }`}
                                        >
                                            <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-white/80">{when(a.createdAt)}</td>
                                            <td className="px-3 py-2.5">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-black text-white">{a.symbol}</span>
                                                    <ChartHint open={chart.open === a.id} />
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
                                        {chart.open === a.id && <StockChartRow symbol={a.symbol} colSpan={6} />}
                                    </Fragment>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                            )}
                        </>
                    )}
                </AlertSection>

                <FnoRanking />
                <WeeklyScreenerSection />
                <NiftySignal />
                <GoldSilverSignal />
                <EtfStrengthSection />
                <Intraday925 />
                <IntradayBreakdownAlert />
                <FnoDoubledFromLow />
                <OpenTrades />
                <PossibleTrades />
                <PossibleDailyTrades />
                </div>

                <p className="mt-8 pt-6 border-t border-white/5 text-[11px] text-muted-foreground/60 leading-relaxed max-w-5xl">
                    Alerts are generated algorithmically for internal review and are not a recommendation to buy, sell or hold any security.
                </p>
            </div>
        </div>
    );
}

export default AlertsScreener;
