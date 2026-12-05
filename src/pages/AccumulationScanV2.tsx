import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { AlertCircle, ArrowUpRight, ChevronDown, ChevronUp, Loader2, Lock, Search, Sparkles } from "lucide-react";
import { getApiUrl } from "@/config/api";
import { Checkbox } from "@/components/ui/checkbox";
import { useLiveData } from "@/hooks/useLiveData";
import { useAuth } from "@/context/AuthContext";

type SlopePoint = { date: string; value: number | null; close?: number | null };
type StockV2 = {
    id: string;
    name?: string;
    inFno: boolean;
    close: number | null;
    closeChangePct: number | null;
    slope: number | null;
    slopeDelta: number | null;
    slopeSeries: SlopePoint[];
    obvSignal: string;
    dailyBreakout: string;
    ema9: number | null;
    ema20: number | null;
    trend10d: string;
    isNew: boolean;
    weeklyRsi?: number | null;
    dailyRsi?: number | null;
    eodClose?: number | null; // latest close from the EOD 'allstocks' sheet
    eodDate?: string | null;
};
type ScanV2 = { asOf: string | null; period?: "weekly" | "daily"; dates: string[]; totalStocks: number; stocks: StockV2[]; refreshedAt?: string };

type SortField = "id" | "close" | "closeChangePct" | "slope" | "slopeDelta";
const SORT_OPTIONS: { field: SortField; label: string }[] = [
    { field: "id", label: "Symbol" },
    { field: "close", label: "Close" },
];

type FilterKey = "new" | "fno" | "etf" | "trendUp" | "trendDown" | "nearEma";
// "Near" = close within this % of the weekly EMA 9 or EMA 20
const NEAR_EMA_PCT = 2;
const FILTER_GROUPS: { title: string; options: { key: FilterKey; label: string }[] }[] = [
    { title: "Show", options: [{ key: "new", label: "New" }, { key: "fno", label: "F&O only" }, { key: "etf", label: "ETF only" }] },
    { title: "Price slope trend", options: [{ key: "trendUp", label: "Increasing" }, { key: "trendDown", label: "Decreasing" }] },
    { title: "Weekly EMAs", options: [{ key: "nearEma", label: `Near EMA 9 / EMA 20 (within ${NEAR_EMA_PCT}%)` }] },
];
const TREND_KEYS: Partial<Record<FilterKey, string>> = { trendUp: "INCREASING", trendDown: "DECREASING" };

const isNear = (close: number | null, ema: number | null) =>
    close !== null && ema !== null && ema > 0 && Math.abs((close - ema) / ema) * 100 <= NEAR_EMA_PCT;
const PREDICATES: Partial<Record<FilterKey, (s: StockV2) => boolean>> = {
    new: (s) => s.isNew,
    fno: (s) => s.inFno,
    // Symbol or name contains BEES or ETF (e.g. GOLDBEES, or HDFCGOLD = "HDFC GOLD ETF")
    etf: (s) => /BEES|ETF/i.test(`${s.id} ${s.name ?? ""}`),
    nearEma: (s) => isNear(s.close, s.ema9) || isNear(s.close, s.ema20),
};

// AND across groups; the trend options combine with OR
function applyFilters(list: StockV2[], active: Set<FilterKey>): StockV2[] {
    const trends = [...active].map((k) => TREND_KEYS[k]).filter(Boolean) as string[];
    return list.filter((s) => {
        for (const key of active) {
            const pred = PREDICATES[key];
            if (pred && !pred(s)) return false;
        }
        return trends.length === 0 || trends.includes(s.trend10d);
    });
}

const fmt = (n: number | null | undefined, digits = 2) =>
    n === null || n === undefined || isNaN(n)
        ? "—"
        : new Intl.NumberFormat("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);

const signed = (n: number | null, suffix = "") => (n === null ? "—" : `${n > 0 ? "+" : ""}${fmt(n)}${suffix}`);
const deltaColor = (n: number | null) => (n === null || n === 0 ? "text-white/50" : n > 0 ? "text-emerald-400" : "text-rose-400");

const formatDate = (iso: string | null) => {
    if (!iso) return "—";
    const d = new Date(`${iso}T00:00:00`);
    return isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

/** Close price (column E) over the last periods. Green if it ended higher than it started, red if lower. */
function PriceSparkline({ series }: { series: SlopePoint[] }) {
    const W = 240, H = 56, PAD = 4;
    const pts = series
        .map((p, i) => ({ i, v: p.close }))
        .filter((p): p is { i: number; v: number } => typeof p.v === "number");
    if (pts.length < 2) return <div className="h-14 flex items-center text-[11px] text-white/30">Not enough history</div>;

    const min = Math.min(...pts.map((p) => p.v));
    const max = Math.max(...pts.map((p) => p.v));
    const range = max - min || 1;
    const x = (i: number) => PAD + (i / (series.length - 1)) * (W - PAD * 2);
    const y = (v: number) => PAD + (1 - (v - min) / range) * (H - PAD * 2);
    const path = pts.map((p, k) => `${k === 0 ? "M" : "L"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
    const first = pts[0].v, last = pts[pts.length - 1];
    const stroke = last.v >= first ? "#34d399" : "#fb7185";

    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-14" preserveAspectRatio="none" role="img"
            aria-label={`Price from ₹${fmt(first)} to ₹${fmt(last.v)} over ${series.length} periods`}>
            <path d={path} fill="none" stroke={stroke} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <circle cx={x(last.i)} cy={y(last.v)} r={3} fill={stroke} />
        </svg>
    );
}

export function AccumulationScanV2() {
    const navigate = useNavigate();
    const { stockData } = useLiveData();
    const [searchTerm, setSearchTerm] = useState("");
    const [activeFilters, setActiveFilters] = useState<Set<FilterKey>>(new Set());
    const toggleFilter = (key: FilterKey) =>
        setActiveFilters((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    const [sortField, setSortField] = useState<SortField>("id");
    const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

    // Elite plan only (isElite already covers tier restrictions being switched off)
    const { isElite, loading: authLoading } = useAuth();
    const locked = !authLoading && !isElite;

    // The server reads the sheet once a day; load once per visit, no polling
    const { data, isLoading, isError } = useQuery<ScanV2>({
        enabled: isElite,
        queryKey: ["accumulation-v2"],
        queryFn: async () => {
            const res = await fetch(getApiUrl("/api/accumulation-v2"));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        },
        staleTime: 60 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    // Only link to stocks that have chart data with real prices
    const chartSymbols = useMemo(
        () => new Set((stockData || [])
            .filter((s: any) => (s.history || []).some((h: any) => typeof h.price === "number" && h.price > 0))
            .map((s: any) => (s.symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, ""))),
        [stockData]
    );

    // Latest price per symbol from the EOD data the rest of the site uses: the live price during
    // market hours, otherwise the last daily close (lasa-master), with the date it's from
    const latestPrice = useMemo(() => {
        const map = new Map<string, { price: number; label: string }>();
        for (const s of (stockData || []) as any[]) {
            const hist = (s.history || []).filter((h: any) => typeof h.price === "number" && h.price > 0);
            const last = hist[hist.length - 1];
            const price = typeof s.price === "number" && s.price > 0 ? s.price : last?.price;
            if (!price) continue;
            const label = last?.isLive ? "Live" : String(last?.date ?? "").replace(/\s*\(LIVE\)/i, "");
            map.set((s.symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), { price, label });
        }
        return map;
    }, [stockData]);

    const stocks = useMemo(() => {
        let list = applyFilters(data?.stocks || [], activeFilters);
        if (searchTerm) {
            const q = searchTerm.toLowerCase().trim();
            list = list.filter((s) => s.id.toLowerCase().includes(q));
        }
        return [...list].sort((a, b) => {
            const va = a[sortField], vb = b[sortField];
            if (typeof va === "number" || typeof vb === "number") {
                const na = typeof va === "number" ? va : -Infinity, nb = typeof vb === "number" ? vb : -Infinity;
                return sortDirection === "asc" ? na - nb : nb - na;
            }
            const cmp = String(va).localeCompare(String(vb));
            return sortDirection === "asc" ? cmp : -cmp;
        });
    }, [data, activeFilters, searchTerm, sortField, sortDirection]);

    const toggleSort = (field: SortField) => {
        if (sortField === field) setSortDirection(sortDirection === "asc" ? "desc" : "asc");
        else {
            setSortField(field);
            setSortDirection(field === "id" ? "asc" : "desc");
        }
    };

    const newCount = (data?.stocks || []).filter((s) => s.isNew).length;
    // The sheet holds weekly (WEEK_ENDING) or daily (DATE) rows; label everything to match
    const weekly = (data?.period ?? "weekly") === "weekly"; // the Observation tab is weekly
    const span = weekly ? "10W" : "10D";
    const countIfToggled = (key: FilterKey) => {
        const next = new Set(activeFilters);
        next.add(key);
        return applyFilters(data?.stocks || [], next).length;
    };

    return (
        <div className="min-h-screen bg-[#020617] text-foreground selection:bg-primary/30 font-sans">
            <div className="relative container mx-auto px-4 py-8">
                {/* Header */}
                <div className="flex flex-col md:flex-row justify-between items-start mb-6 gap-4">
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                            Accumulation Scan <span className="text-indigo-400">2.0</span>
                        </h1>
                        <p className="text-[15px] text-muted-foreground mb-2">
                            Stocks with OBV accumulation and an OBV breakout, with the {weekly ? "10-week" : "10-day"} price trend.
                        </p>
                        {!locked && <p className="text-[13px] text-muted-foreground/60 mb-3">
                            {weekly ? "Week ending" : "Data as of"} {formatDate(data?.asOf ?? null)} · updated daily · {data ? `${data.stocks.length} stocks` : "loading"}
                            {newCount > 0 && <> · <span className="text-amber-400">{newCount} new {weekly ? "this week" : "today"}</span></>}
                        </p>}
                        <p className="text-xs font-semibold text-amber-400/90">No Buy/Sell Recommendations</p>
                    </div>
                    {isElite && <div className="relative w-full md:w-64 mt-2">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
                        <input
                            type="text"
                            placeholder="Search symbol..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0f172a] border border-white/5 focus:border-white/20 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-all"
                        />
                    </div>}
                </div>

                {locked ? (
                    <div className="flex flex-col items-center justify-center py-20 px-6 text-center bg-[#0f172a]/50 border border-white/10 rounded-xl">
                        <div className="h-16 w-16 bg-background border border-white/10 rounded-2xl flex items-center justify-center mb-5 shadow-2xl">
                            <Lock className="w-8 h-8 text-primary" />
                        </div>
                        <h3 className="text-xl font-bold tracking-tight text-white mb-2">Elite Feature</h3>
                        <p className="text-sm text-muted-foreground max-w-md leading-relaxed mb-6">
                            Accumulation Scan 2.0 is available on the Elite plan.
                        </p>
                        <Link
                            to="/pricing"
                            className="px-6 py-2.5 rounded-full bg-primary/20 border border-primary/30 text-primary text-sm font-bold tracking-wide hover:bg-primary hover:text-white transition-colors"
                        >
                            Upgrade to ELITE
                        </Link>
                    </div>
                ) : isLoading || authLoading ? (
                    <div className="flex flex-col items-center justify-center py-24 gap-4 bg-[#0f172a]/50 border border-white/5 rounded-xl">
                        <Loader2 className="w-8 h-8 text-primary animate-spin" />
                        <p className="text-[11px] font-black text-muted-foreground uppercase tracking-widest">Loading...</p>
                    </div>
                ) : isError || !data ? (
                    <div className="flex flex-col items-center justify-center py-24 text-center bg-[#0f172a]/50 border border-white/5 rounded-xl">
                        <AlertCircle className="w-12 h-12 text-muted-foreground/30 mb-3" />
                        <h3 className="text-[14px] font-black text-white mb-1 uppercase tracking-widest">Data unavailable</h3>
                        <p className="text-[11px] text-muted-foreground max-w-md font-bold">The scan couldn't be loaded. Please try again later.</p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {/* Checkbox filters: AND across groups, OR within the trend group */}
                        <div className="rounded-xl border border-white/10 bg-[#0f172a]/60 p-4">
                            <div className="flex items-center justify-between mb-3">
                                <p className="text-xs font-bold uppercase tracking-widest text-white/60">
                                    Filters <span className="text-white/40 normal-case tracking-normal font-medium">· {stocks.length} of {data.stocks.length} stocks</span>
                                </p>
                                {activeFilters.size > 0 && (
                                    <button onClick={() => setActiveFilters(new Set())} className="text-xs font-semibold text-indigo-300 hover:text-indigo-200">
                                        Clear all
                                    </button>
                                )}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-4">
                                {FILTER_GROUPS.map((group) => (
                                    <fieldset key={group.title}>
                                        <legend className="text-[10px] font-bold uppercase tracking-wider text-white/40 mb-2">{group.title}{group.title === "Price slope trend" ? ` (${span})` : ""}</legend>
                                        <div className="space-y-2">
                                            {group.options.map((opt) => {
                                                const id = `acc2-filter-${opt.key}`;
                                                const checked = activeFilters.has(opt.key);
                                                return (
                                                    <label key={opt.key} htmlFor={id} className="flex items-center gap-2.5 cursor-pointer select-none">
                                                        <Checkbox id={id} checked={checked} onCheckedChange={() => toggleFilter(opt.key)} />
                                                        <span className={`text-sm ${checked ? "text-white" : "text-white/70"}`}>
                                                            {opt.label}
                                                            <span className="ml-1.5 text-xs tabular-nums text-white/40">
                                                                ({checked ? stocks.length : countIfToggled(opt.key)})
                                                            </span>
                                                        </span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </fieldset>
                                ))}
                            </div>
                        </div>

                        <div className="flex justify-end">
                            <div className="flex items-center gap-1.5 overflow-x-auto">
                                <span className="text-[11px] text-white/40 uppercase tracking-widest mr-1">Sort</span>
                                {SORT_OPTIONS.map((opt) => (
                                    <button key={opt.field} onClick={() => toggleSort(opt.field)}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap flex items-center gap-1 transition-all ${sortField === opt.field ? "bg-indigo-500 text-white" : "bg-white/5 text-white/70 hover:text-white hover:bg-white/10 border border-white/10"}`}>
                                        {opt.label}
                                        {sortField === opt.field && (sortDirection === "asc" ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {stocks.length === 0 ? (
                            <div className="py-16 text-center text-sm text-muted-foreground bg-[#0f172a]/50 border border-white/5 rounded-xl">
                                No stocks match these filters.
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                                {stocks.map((s, idx) => {
                                    const hasChart = chartSymbols.has(s.id.replace(/[^A-Z0-9]/g, ""));
                                    return (
                                        <motion.div
                                            key={s.id}
                                            initial={{ opacity: 0, y: 12 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            transition={{ delay: Math.min(idx, 12) * 0.03 }}
                                            onClick={hasChart ? () => navigate(`/stocks?symbol=${s.id}`) : undefined}
                                            className={`group relative rounded-2xl border border-white/10 bg-[#0f172a]/60 backdrop-blur-xl p-4 sm:p-5 transition-all duration-300 shadow-xl ${hasChart ? "cursor-pointer hover:border-indigo-500/40 hover:bg-white/[0.04] hover:-translate-y-0.5" : ""}`}
                                        >
                                            {/* Header */}
                                            <div className="flex items-start justify-between gap-3 mb-3">
                                                <div className="min-w-0">
                                                    <h3 className={`text-base font-black text-white tracking-tight truncate transition-colors ${hasChart ? "group-hover:text-indigo-300" : ""}`}>{s.id}</h3>
                                                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                                        {s.inFno && <span className="px-1.5 py-0.5 rounded border border-sky-500/30 bg-sky-500/10 text-sky-300 text-[10px] font-bold tracking-wider">F&O</span>}
                                                        {s.isNew && <span className="px-1.5 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-300 text-[10px] font-bold tracking-wider flex items-center gap-1"><Sparkles className="w-3 h-3" />NEW</span>}
                                                    </div>
                                                </div>
                                                {hasChart && (
                                                    <div className="p-2 rounded-xl bg-white/5 border border-white/10 text-cyan-400 group-hover:bg-indigo-500 group-hover:text-white group-hover:border-indigo-500 transition-all duration-200 shrink-0">
                                                        <ArrowUpRight className="w-3.5 h-3.5" />
                                                    </div>
                                                )}
                                            </div>

                                            {/* Weekly close (Observation tab) and the latest EOD / live price */}
                                            <div className="flex items-end justify-between gap-2 mb-3">
                                                <div>
                                                    <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest mb-0.5">{weekly ? "Close (W)" : "Close"}</p>
                                                    <p className="text-xl sm:text-2xl font-black tabular-nums text-white">₹{fmt(s.close)}</p>
                                                </div>
                                                {(() => {
                                                    // Live / latest daily price if the stock is in the site's list, else the EOD sheet's close
                                                    const cur = latestPrice.get(s.id.replace(/[^A-Z0-9]/g, ""))
                                                        ?? (s.eodClose ? { price: s.eodClose, label: s.eodDate || "EOD" } : undefined);
                                                    if (!cur) return null;
                                                    const chg = s.close ? ((cur.price - s.close) / s.close) * 100 : null;
                                                    return (
                                                        <div className="text-right">
                                                            <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest mb-0.5">
                                                                Current{cur.label ? ` · ${cur.label}` : ""}
                                                            </p>
                                                            <p className="text-base sm:text-lg font-black tabular-nums text-white/90">
                                                                ₹{fmt(cur.price)}
                                                                {chg !== null && (
                                                                    <span className={`ml-1.5 text-[11px] font-bold ${chg >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                                                                        {chg >= 0 ? "+" : ""}{chg.toFixed(2)}%
                                                                    </span>
                                                                )}
                                                            </p>
                                                        </div>
                                                    );
                                                })()}
                                            </div>

                                            {/* Price line chart */}
                                            <div className="rounded-lg bg-black/20 border border-white/5 px-2 pt-1.5 pb-1 mb-3">
                                                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider mb-0.5">
                                                    <span className="text-white/40">Price ({span})</span>
                                                </div>
                                                <PriceSparkline series={s.slopeSeries} />
                                            </div>

                                            {/* Signals (K, L, Q) */}
                                            <div className="flex flex-wrap gap-1.5 mb-3">
                                                <span className="px-2 py-0.5 rounded border border-emerald-500/20 bg-emerald-500/5 text-emerald-400 text-[10px] font-bold tracking-wider">{s.obvSignal || "—"}</span>
                                                <span className="px-2 py-0.5 rounded border border-emerald-500/20 bg-emerald-500/5 text-emerald-400 text-[10px] font-bold tracking-wider">{weekly ? "WEEKLY" : "DAILY"} BO: {s.dailyBreakout || "—"}</span>
                                                <span className={`px-2 py-0.5 rounded border text-[10px] font-bold tracking-wider ${s.trend10d === "INCREASING" ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-400" : s.trend10d === "DECREASING" ? "border-rose-500/20 bg-rose-500/5 text-rose-400" : "border-white/10 bg-white/5 text-white/60"}`}>
                                                    {span}: {s.trend10d || "—"}
                                                </span>
                                            </div>

                                            {/* Weekly EMAs and RSIs */}
                                            <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-3 border-t border-white/5">
                                                <div>
                                                    <p className="text-[9px] sm:text-[10px] text-white/40 font-bold uppercase tracking-wider whitespace-nowrap">EMA 9 (W)</p>
                                                    <p className="text-[11px] sm:text-xs font-bold tabular-nums text-white/80">₹{fmt(s.ema9)}</p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="text-[9px] sm:text-[10px] text-white/40 font-bold uppercase tracking-wider whitespace-nowrap">EMA 20 (W)</p>
                                                    <p className="text-[11px] sm:text-xs font-bold tabular-nums text-white/80">₹{fmt(s.ema20)}</p>
                                                </div>
                                                <div>
                                                    <p className="text-[9px] sm:text-[10px] text-white/40 font-bold uppercase tracking-wider whitespace-nowrap">RSI (W)</p>
                                                    <p className="text-[11px] sm:text-xs font-bold tabular-nums text-white/80">{fmt(s.weeklyRsi ?? null)}</p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="text-[9px] sm:text-[10px] text-white/40 font-bold uppercase tracking-wider whitespace-nowrap">RSI (D)</p>
                                                    <p className="text-[11px] sm:text-xs font-bold tabular-nums text-white/80">{fmt(s.dailyRsi ?? null)}</p>
                                                </div>
                                            </div>
                                        </motion.div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                <p className="mt-8 pt-6 border-t border-white/5 text-[11px] text-muted-foreground/60 leading-relaxed max-w-5xl">
                    Screener results are generated algorithmically and are for educational and informational purposes only. They are not a recommendation to buy, sell or hold any security. Lasa Research Services (Analyst: Dheeraj Sogani), SEBI Registered Research Analyst, Reg. No. INH000030144.
                </p>
            </div>
        </div>
    );
}

export default AccumulationScanV2;
