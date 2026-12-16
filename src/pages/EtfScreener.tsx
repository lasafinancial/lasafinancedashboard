import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ChevronDown, ChevronUp, Layers, Loader2, Lock, Search } from "lucide-react";
import { getApiUrl } from "@/config/api";
import { AlertSection } from "@/components/alerts/AlertSection";
import { useLiveData } from "@/hooks/useLiveData";
import { useAuth } from "@/context/AuthContext";

type Etf = {
    id: string;
    name: string;
    close: number | null;
    obvSignal: string;
    breakout: string;
    signalChanged: boolean;
    ema9: number | null;
    ema20: number | null;
    trend10d: string;
    weeklyRsi: number | null;
    dailyRsi: number | null;
    eodClose?: number | null;
    eodDate?: string | null;
};
type EtfData = { asOf: string | null; period?: "weekly" | "daily"; etfs: Etf[] };

type SortField = "id" | "close" | "current" | "obvSignal" | "weeklyRsi" | "dailyRsi" | "ema9" | "ema20";
type ObvFilter = "all" | "ACCUMULATION" | "DISTRIBUTION";

const fmt = (n: number | null | undefined, digits = 2) =>
    n === null || n === undefined || isNaN(n)
        ? "—"
        : new Intl.NumberFormat("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);

const formatDate = (iso: string | null) =>
    iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

const rsiTone = (v: number | null) =>
    v === null ? "text-white/40" : v >= 70 ? "text-amber-300" : v <= 30 ? "text-sky-300" : "text-white/80";

/** Every ETF with its weekly strength, weekly/daily RSI and weekly EMA 9/20 (Weekly-Backtest Observation tab).
 *  embedded: shown as a section inside another page (the admin Alerts page) rather than as its own page. */
function EtfStrength({ embedded = false }: { embedded?: boolean }) {
    const { isElite, loading: authLoading } = useAuth();
    const locked = !authLoading && !isElite;
    const { stockData } = useLiveData();
    const [search, setSearch] = useState("");
    const [obvFilter, setObvFilter] = useState<ObvFilter>("all");
    // In the Alerts section the list is always weekly-breakout ETFs only
    const [boOnly, setBoOnly] = useState(embedded);
    const [sortField, setSortField] = useState<SortField>("id");
    const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

    const { data, isLoading, isError } = useQuery<EtfData>({
        queryKey: ["etf-obv"],
        enabled: isElite,
        queryFn: async () => {
            const res = await fetch(getApiUrl("/api/etf-obv"));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        },
        staleTime: 60 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    // Current price: live / latest daily close from the site's data, else the EOD sheet's close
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
    const currentOf = (e: Etf) =>
        latestPrice.get(e.id.replace(/[^A-Z0-9]/g, "")) ?? (e.eodClose ? { price: e.eodClose, label: e.eodDate || "EOD" } : undefined);

    const all = data?.etfs ?? [];
    const counts = useMemo(
        () => ({
            ACCUMULATION: all.filter((e) => e.obvSignal === "ACCUMULATION").length,
            DISTRIBUTION: all.filter((e) => e.obvSignal === "DISTRIBUTION").length,
        }),
        [all]
    );

    const rows = useMemo(() => {
        const q = search.trim().toUpperCase();
        const list = all.filter(
            (e) =>
                (!q || e.id.includes(q) || e.name.toUpperCase().includes(q)) &&
                (obvFilter === "all" || e.obvSignal === obvFilter) &&
                (!boOnly || e.breakout === "YES")
        );
        const val = (e: Etf): string | number | null => (sortField === "current" ? currentOf(e)?.price ?? null : e[sortField]);
        return [...list].sort((a, b) => {
            const va = val(a), vb = val(b);
            if (va === null) return 1;
            if (vb === null) return -1;
            const c = typeof va === "string" ? va.localeCompare(vb as string) : (va as number) - (vb as number);
            return sortDir === "asc" ? c : -c;
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [all, search, obvFilter, boOnly, sortField, sortDir, latestPrice]);

    const toggleSort = (f: SortField) => {
        if (sortField === f) setSortDir(sortDir === "asc" ? "desc" : "asc");
        else {
            setSortField(f);
            setSortDir(f === "id" || f === "obvSignal" ? "asc" : "desc");
        }
    };
    const Th = ({ f, children, right = true }: { f: SortField; children: React.ReactNode; right?: boolean }) => (
        <th
            onClick={() => toggleSort(f)}
            className={`px-3 py-3 cursor-pointer hover:text-white transition-colors whitespace-nowrap ${right ? "text-right" : "text-left"}`}
        >
            {children}
            {sortField === f && (sortDir === "asc" ? <ChevronUp className="w-3 h-3 inline ml-0.5" /> : <ChevronDown className="w-3 h-3 inline ml-0.5" />)}
        </th>
    );

    const weekly = (data?.period ?? "weekly") === "weekly";

    const body = (
        <>
                <div className={`flex flex-col md:flex-row justify-between items-start gap-4 ${embedded ? "mb-4" : "mb-6"}`}>
                    <div>
                        {embedded ? null : (
                            <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                                ETF <span className="text-indigo-400">Strength</span>
                            </h1>
                        )}
                        <p className="text-[15px] text-muted-foreground mb-2">
                            Every ETF with its weekly strength, weekly &amp; daily RSI and weekly EMA 9 / EMA 20.
                        </p>
                        {!locked && (
                            <p className="text-[13px] text-muted-foreground/60 mb-3">
                                {weekly ? "Week ending" : "Data as of"} {formatDate(data?.asOf ?? null)} · updated daily ·{" "}
                                {data ? `${all.length} ETFs (${counts.ACCUMULATION} accumulation, ${counts.DISTRIBUTION} distribution)` : "loading"}
                            </p>
                        )}
                        {!embedded && <p className="text-xs font-semibold text-amber-400/90">No Buy/Sell Recommendations</p>}
                    </div>
                    {isElite && (
                        <div className="relative w-full md:w-64 mt-2">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
                            <input
                                type="text"
                                placeholder="Search ETF..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0f172a] border border-white/5 focus:border-white/20 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-all"
                            />
                        </div>
                    )}
                </div>

                {locked ? (
                    <div className="flex flex-col items-center justify-center py-20 px-6 text-center bg-[#0f172a]/50 border border-white/10 rounded-xl">
                        <div className="h-16 w-16 bg-background border border-white/10 rounded-2xl flex items-center justify-center mb-5 shadow-2xl">
                            <Lock className="w-8 h-8 text-primary" />
                        </div>
                        <h3 className="text-xl font-bold tracking-tight text-white mb-2">Elite Feature</h3>
                        <p className="text-sm text-muted-foreground max-w-md leading-relaxed mb-6">The ETF Strength screener is available on the Elite plan.</p>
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
                    </div>
                ) : isError || !data ? (
                    <div className="flex flex-col items-center justify-center py-24 text-center bg-[#0f172a]/50 border border-white/5 rounded-xl">
                        <AlertCircle className="w-12 h-12 text-muted-foreground/30 mb-3" />
                        <h3 className="text-sm font-black text-white mb-1 uppercase tracking-widest">Data unavailable</h3>
                        <p className="text-xs text-muted-foreground">The ETF list couldn't be loaded. Please try again later.</p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <div className="flex flex-wrap items-center gap-2">
                            {(["all", "ACCUMULATION", "DISTRIBUTION"] as ObvFilter[]).map((f) => (
                                <button
                                    key={f}
                                    onClick={() => setObvFilter(f)}
                                    className={`px-3 py-1.5 rounded-full border text-xs font-bold transition-colors ${
                                        obvFilter === f ? "border-indigo-400/50 bg-indigo-500/15 text-indigo-200" : "border-white/10 bg-white/[0.03] text-white/60 hover:text-white"
                                    }`}
                                >
                                    {f === "all" ? `All (${all.length})` : `${f[0]}${f.slice(1).toLowerCase()} (${counts[f]})`}
                                </button>
                            ))}
                            {!embedded && (
                                <button
                                    onClick={() => setBoOnly(!boOnly)}
                                    className={`px-3 py-1.5 rounded-full border text-xs font-bold transition-colors ${
                                        boOnly ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200" : "border-white/10 bg-white/[0.03] text-white/60 hover:text-white"
                                    }`}
                                >
                                    {weekly ? "Weekly" : "Daily"} breakout only
                                </button>
                            )}
                            <span className="text-xs text-white/40 ml-1">{rows.length} shown</span>
                        </div>

                        <div className="overflow-auto max-h-[70vh] rounded-xl border border-white/10 bg-[#0f172a]/50">
                            <table className="w-full text-sm min-w-[980px]">
                                <thead className="sticky top-0 z-10 bg-[#0f172a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)] text-[11px] font-black text-white/60 uppercase tracking-widest">
                                    <tr>
                                        <Th f="id" right={false}>ETF</Th>
                                        <Th f="close">Close ({weekly ? "W" : "D"})</Th>
                                        <Th f="current">Current Price</Th>
                                        <Th f="obvSignal" right={false}>Strength</Th>
                                        <Th f="weeklyRsi">RSI (W)</Th>
                                        <Th f="dailyRsi">RSI (D)</Th>
                                        <Th f="ema9">EMA 9 (W)</Th>
                                        <Th f="ema20">EMA 20 (W)</Th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((e) => {
                                        const cur = currentOf(e);
                                        const acc = e.obvSignal === "ACCUMULATION";
                                        return (
                                            <tr key={e.id} className="border-b border-white/5 hover:bg-white/[0.03]">
                                                <td className="px-3 py-2.5">
                                                    <p className="font-black text-white">{e.id}</p>
                                                    <p className="text-[11px] text-muted-foreground truncate max-w-[260px]" title={e.name}>{e.name}</p>
                                                </td>
                                                <td className="px-3 py-2.5 text-right tabular-nums font-bold text-white">₹{fmt(e.close)}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums">
                                                    {cur ? (
                                                        <>
                                                            <span className="font-bold text-white/90">₹{fmt(cur.price)}</span>
                                                            <p className="text-[10px] text-muted-foreground">{cur.label}</p>
                                                        </>
                                                    ) : (
                                                        <span className="text-white/30">—</span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2.5">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-black tracking-wider ${
                                                            acc ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                                                        }`}>
                                                            {e.obvSignal || "—"}
                                                        </span>
                                                        {e.breakout === "YES" && (
                                                            <span className="px-1.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-[10px] font-black tracking-wider">
                                                                {weekly ? "WEEKLY" : "DAILY"} BO
                                                            </span>
                                                        )}
                                                        {e.signalChanged && (
                                                            <span className="px-1.5 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-300 text-[10px] font-black tracking-wider">NEW</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className={`px-3 py-2.5 text-right tabular-nums font-bold ${rsiTone(e.weeklyRsi)}`}>{fmt(e.weeklyRsi)}</td>
                                                <td className={`px-3 py-2.5 text-right tabular-nums font-bold ${rsiTone(e.dailyRsi)}`}>{fmt(e.dailyRsi)}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums text-white/80">₹{fmt(e.ema9)}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums text-white/80">₹{fmt(e.ema20)}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

        </>
    );

    if (embedded)
        return (
            <AlertSection
                id="etf-strength"
                title="ETF Strength · Weekly Breakout"
                icon={Layers}
                badge={data ? rows.length : undefined}
                summary="ETFs with a weekly breakout · once a day"
            >
                {body}
            </AlertSection>
        );

    return (
        <div className="min-h-screen bg-[#020617] text-foreground selection:bg-primary/30 font-sans">
            <div className="relative container mx-auto px-4 py-8">
                {body}
                <p className="mt-8 pt-6 border-t border-white/5 text-[11px] text-muted-foreground/60 leading-relaxed max-w-5xl">
                    Screener results are generated algorithmically and are for educational and informational purposes only. They are not a recommendation to buy, sell or hold any security. Lasa Research Services (Analyst: Dheeraj Sogani), SEBI Registered Research Analyst, Reg. No. INH000030144.
                </p>
            </div>
        </div>
    );
}

/** The ETF Strength screener page (Elite) */
export function EtfScreener() {
    return <EtfStrength />;
}

/** The same ETF list as a section of the admin Alerts page */
export function EtfStrengthSection() {
    return <EtfStrength embedded />;
}

export default EtfScreener;
